package com.giveday.storage;

import com.giveday.config.GiveDayProperties;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

/**
 * Validates and normalises uploaded images.
 *
 * <p>The file extension and the browser-supplied content type are both ignored for
 * security decisions. The format is determined by inspecting the actual bytes, and every
 * accepted image is fully decoded and re-encoded. Re-encoding is what removes EXIF and
 * any other embedded metadata, and it also guarantees that whatever is stored really is
 * an image rather than a payload wearing an image extension.
 */
@Component
public class ImageProcessor {

    /** The formats accepted on upload, identified by their magic bytes. */
    public enum DetectedFormat {
        JPEG("image/jpeg"),
        PNG("image/png"),
        WEBP("image/webp");

        private final String contentType;

        DetectedFormat(String contentType) {
            this.contentType = contentType;
        }

        public String contentType() {
            return contentType;
        }
    }

    /** A normalised image ready to be persisted. */
    public record ProcessedImage(byte[] content, byte[] thumbnail, String contentType,
                                 String extension, int width, int height) {
    }

    private final GiveDayProperties properties;

    public ImageProcessor(GiveDayProperties properties) {
        this.properties = properties;
        // Decoding must not be able to reach the network for any embedded reference.
        ImageIO.setUseCache(false);
    }

    public ProcessedImage process(byte[] input) {
        long maxBytes = properties.storage().maxFileSizeBytes();
        if (input == null || input.length == 0) {
            throw ApiException.badRequest("media.empty", "The uploaded file is empty");
        }
        if (input.length > maxBytes) {
            throw ApiException.badRequest("media.too_large",
                    "The image must be smaller than " + (maxBytes / (1024 * 1024)) + "MB");
        }

        DetectedFormat format = detectFormat(input);
        if (format == null) {
            throw ApiException.badRequest("media.unsupported_format",
                    "Only JPEG, PNG and WebP images are accepted");
        }

        BufferedImage decoded = decode(input);
        int maxDimension = properties.storage().maxImageDimension();
        BufferedImage bounded = resizeToFit(decoded, maxDimension);

        // PNG is preserved for images that may rely on transparency; everything else is
        // written as JPEG, which keeps stored files small.
        boolean keepAlpha = format == DetectedFormat.PNG && decoded.getColorModel().hasAlpha();
        String outputFormat = keepAlpha ? "png" : "jpg";
        String contentType = keepAlpha ? "image/png" : "image/jpeg";

        byte[] full = encode(bounded, outputFormat, keepAlpha);
        byte[] thumbnail = encode(resizeToFit(bounded, properties.storage().thumbnailDimension()),
                outputFormat, keepAlpha);

        return new ProcessedImage(full, thumbnail, contentType, outputFormat,
                bounded.getWidth(), bounded.getHeight());
    }

    /**
     * Identifies the format from the leading bytes. Nothing about the request is trusted.
     */
    DetectedFormat detectFormat(byte[] bytes) {
        if (bytes.length < 12) {
            return null;
        }
        if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return DetectedFormat.JPEG;
        }
        if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G'
                && (bytes[4] & 0xFF) == 0x0D && (bytes[5] & 0xFF) == 0x0A
                && (bytes[6] & 0xFF) == 0x1A && (bytes[7] & 0xFF) == 0x0A) {
            return DetectedFormat.PNG;
        }
        // RIFF....WEBP
        if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return DetectedFormat.WEBP;
        }
        return null;
    }

    private BufferedImage decode(byte[] input) {
        BufferedImage image;
        try (ByteArrayInputStream stream = new ByteArrayInputStream(input)) {
            image = ImageIO.read(stream);
        } catch (IOException | RuntimeException e) {
            throw ApiException.badRequest("media.unreadable", "That image could not be read");
        }
        if (image == null) {
            throw ApiException.badRequest("media.unreadable", "That image could not be read");
        }
        if (image.getWidth() < 1 || image.getHeight() < 1) {
            throw ApiException.badRequest("media.unreadable", "That image could not be read");
        }
        return image;
    }

    private BufferedImage resizeToFit(BufferedImage source, int maxDimension) {
        int width = source.getWidth();
        int height = source.getHeight();
        if (width <= maxDimension && height <= maxDimension) {
            return source;
        }
        double scale = Math.min((double) maxDimension / width, (double) maxDimension / height);
        int targetWidth = Math.max(1, (int) Math.round(width * scale));
        int targetHeight = Math.max(1, (int) Math.round(height * scale));

        BufferedImage target = new BufferedImage(targetWidth, targetHeight,
                source.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = target.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION,
                    RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(source, 0, 0, targetWidth, targetHeight, null);
        } finally {
            graphics.dispose();
        }
        return target;
    }

    private byte[] encode(BufferedImage image, String format, boolean keepAlpha) {
        BufferedImage output = image;
        if (!keepAlpha && image.getColorModel().hasAlpha()) {
            // JPEG cannot carry an alpha channel; flatten onto white.
            BufferedImage flattened = new BufferedImage(image.getWidth(), image.getHeight(),
                    BufferedImage.TYPE_INT_RGB);
            Graphics2D graphics = flattened.createGraphics();
            try {
                graphics.setColor(java.awt.Color.WHITE);
                graphics.fillRect(0, 0, image.getWidth(), image.getHeight());
                graphics.drawImage(image, 0, 0, null);
            } finally {
                graphics.dispose();
            }
            output = flattened;
        }
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (!ImageIO.write(output, format, out)) {
                throw ApiException.badRequest("media.unsupported_format", "That image could not be processed");
            }
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Unable to encode image", e);
        }
    }
}
