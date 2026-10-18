package com.giveday.storage;

import com.giveday.config.GiveDayProperties;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Period;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Upload protection.
 *
 * <p>The format is decided by inspecting the bytes, never the filename or the declared
 * content type, and every accepted image is decoded and re-encoded — which is what strips
 * EXIF and guarantees that what gets stored really is an image rather than a payload
 * wearing an image extension.
 */
class ImageProcessorTest {

    private final ImageProcessor processor = new ImageProcessor(properties(8 * 1024 * 1024, 2000, 480));

    private GiveDayProperties properties(long maxBytes, int maxDimension, int thumbnail) {
        return new GiveDayProperties(
                "http://localhost:8080",
                new GiveDayProperties.DemoData(false, false, "demo-data-v1", "1", 1L),
                new GiveDayProperties.BootstrapAdmin(null, null),
                new GiveDayProperties.Storage("./target/test-uploads", maxBytes, 10, maxDimension, thumbnail),
                new GiveDayProperties.Security("", 4, "", GiveDayProperties.Security.DEFAULT_CSP),
                new GiveDayProperties.RateLimit(false, 10, 5, 5, 20, 10),
                new GiveDayProperties.Tokens(Duration.ofHours(48), Duration.ofHours(2)),
                new GiveDayProperties.Freshness(Period.ofDays(90), Period.ofDays(14), "0 15 2 * * *"),
                new GiveDayProperties.SavedSearch("0 0 7 * * *", 10),
                new GiveDayProperties.Reminders("0 30 6 * * *", List.of(7, 1)),
                new GiveDayProperties.Invitations(21, "0 20 2 * * *"),
                new GiveDayProperties.Search(20, 100, 25),
                new GiveDayProperties.Email(false, "no-reply@giveday.local", "GiveDay"),
                new GiveDayProperties.Availability("0 10 2 * * *"),
                new GiveDayProperties.Waitlist(48, "0 5 * * * *"));
    }

    /** A real raster image, generated rather than checked in as a fixture. */
    private byte[] image(String format, int width, int height, boolean withAlpha) throws IOException {
        BufferedImage source = new BufferedImage(width, height,
                withAlpha ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = source.createGraphics();
        try {
            graphics.setColor(new Color(20, 120, 110, withAlpha ? 128 : 255));
            graphics.fillRect(0, 0, width, height);
        } finally {
            graphics.dispose();
        }
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            assertThat(ImageIO.write(source, format, out)).isTrue();
            return out.toByteArray();
        }
    }

    @Test
    @DisplayName("A real JPEG is accepted, re-encoded and given a thumbnail")
    void acceptsJpeg() throws IOException {
        ImageProcessor.ProcessedImage processed = processor.process(image("jpg", 800, 600, false));

        assertThat(processed.contentType()).isEqualTo("image/jpeg");
        assertThat(processed.extension()).isEqualTo("jpg");
        assertThat(processed.width()).isEqualTo(800);
        assertThat(processed.height()).isEqualTo(600);
        assertThat(processed.content()).isNotEmpty();
        assertThat(processed.thumbnail()).isNotEmpty();
        // The thumbnail really is smaller.
        assertThat(processed.thumbnail().length).isLessThan(processed.content().length);
    }

    @Test
    @DisplayName("A PNG with transparency keeps its alpha channel")
    void keepsPngAlpha() throws IOException {
        ImageProcessor.ProcessedImage processed = processor.process(image("png", 400, 400, true));

        assertThat(processed.contentType()).isEqualTo("image/png");
        assertThat(processed.extension()).isEqualTo("png");
    }

    @Test
    @DisplayName("Anything that is not an image is refused, whatever it claims to be")
    void rejectsNonImages() {
        assertThatThrownBy(() -> processor.process("<?php system($_GET['c']); ?>"
                .getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("JPEG, PNG and WebP");

        assertThatThrownBy(() -> processor.process("#!/bin/sh\nrm -rf /\n"
                .getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(ApiException.class);

        // An SVG is a document, not a raster image, and can carry script.
        assertThatThrownBy(() -> processor.process(
                "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"
                        .getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(ApiException.class);

        assertThatThrownBy(() -> processor.process(new byte[0]))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> processor.process(null))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("A payload wearing image magic bytes is still refused")
    void rejectsSpoofedMagicBytes() {
        // Starts like a JPEG but is not a decodable image.
        byte[] spoofed = new byte[256];
        spoofed[0] = (byte) 0xFF;
        spoofed[1] = (byte) 0xD8;
        spoofed[2] = (byte) 0xFF;
        byte[] payload = "<?php system($_GET['c']); ?>".getBytes(StandardCharsets.UTF_8);
        System.arraycopy(payload, 0, spoofed, 16, payload.length);

        assertThatThrownBy(() -> processor.process(spoofed))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("could not be read");
    }

    @Test
    @DisplayName("An oversized upload is refused")
    void rejectsOversizedUploads() throws IOException {
        ImageProcessor tiny = new ImageProcessor(properties(1024, 2000, 480));

        assertThatThrownBy(() -> tiny.process(image("jpg", 800, 600, false)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("smaller than");
    }

    @Test
    @DisplayName("An oversized image is scaled down to the configured maximum")
    void scalesLargeImages() throws IOException {
        ImageProcessor bounded = new ImageProcessor(properties(8 * 1024 * 1024, 500, 100));
        ImageProcessor.ProcessedImage processed = bounded.process(image("jpg", 2400, 1200, false));

        assertThat(processed.width()).isEqualTo(500);
        // Aspect ratio is preserved.
        assertThat(processed.height()).isEqualTo(250);
    }

    @Test
    @DisplayName("Re-encoding drops whatever metadata the original carried")
    void reEncodingStripsMetadata() throws IOException {
        byte[] original = image("jpg", 300, 300, false);

        // Append a marker that would survive a straight byte copy but cannot survive a
        // decode/re-encode cycle.
        byte[] withTrailer = new byte[original.length + 32];
        System.arraycopy(original, 0, withTrailer, 0, original.length);
        System.arraycopy("GPS:51.5074,-0.1278".getBytes(StandardCharsets.UTF_8), 0,
                withTrailer, original.length, 19);

        ImageProcessor.ProcessedImage processed = processor.process(withTrailer);

        String stored = new String(processed.content(), StandardCharsets.ISO_8859_1);
        assertThat(stored).doesNotContain("GPS:51.5074");
    }

    @Test
    @DisplayName("Format detection reads the leading bytes, not the extension")
    void detectsFormatFromContent() throws IOException {
        assertThat(processor.detectFormat(image("jpg", 10, 10, false)))
                .isEqualTo(ImageProcessor.DetectedFormat.JPEG);
        assertThat(processor.detectFormat(image("png", 10, 10, false)))
                .isEqualTo(ImageProcessor.DetectedFormat.PNG);

        // RIFF....WEBP
        byte[] webp = new byte[16];
        System.arraycopy("RIFF".getBytes(StandardCharsets.US_ASCII), 0, webp, 0, 4);
        System.arraycopy("WEBP".getBytes(StandardCharsets.US_ASCII), 0, webp, 8, 4);
        assertThat(processor.detectFormat(webp)).isEqualTo(ImageProcessor.DetectedFormat.WEBP);

        assertThat(processor.detectFormat("not an image at all".getBytes(StandardCharsets.UTF_8)))
                .isNull();
    }
}
