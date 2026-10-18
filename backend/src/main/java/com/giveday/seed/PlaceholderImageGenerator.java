package com.giveday.seed;

import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Ellipse2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Random;

/**
 * Draws simple placeholder imagery for the demo dataset.
 *
 * <p>Generated locally rather than downloaded, so the demo has no dependency on external
 * image URLs that may disappear and brings in no third-party copyrighted content. Each
 * image is a soft two-tone gradient with a couple of translucent shapes and the subject's
 * initials, which is enough to make cards and galleries look populated.
 */
@Component
public class PlaceholderImageGenerator {

    /** Muted, marketplace-appropriate pairs. Deliberately not bright charity primaries. */
    private static final Color[][] PALETTES = {
            { new Color(0x0F, 0x76, 0x6E), new Color(0x0D, 0x94, 0x88) },
            { new Color(0x1E, 0x40, 0xAF), new Color(0x3B, 0x82, 0xF6) },
            { new Color(0x57, 0x53, 0x4E), new Color(0x8A, 0x85, 0x80) },
            { new Color(0x7C, 0x2D, 0x12), new Color(0xC2, 0x41, 0x0C) },
            { new Color(0x14, 0x53, 0x2D), new Color(0x22, 0x8B, 0x45) },
            { new Color(0x4C, 0x1D, 0x95), new Color(0x7C, 0x3A, 0xED) },
    };

    /**
     * @param seed a stable value (such as a title) so the same subject always gets the
     *             same picture across seeding runs
     */
    public byte[] generate(String label, String seed, int width, int height) {
        Random random = new Random(seed == null ? 0 : seed.hashCode());
        Color[] palette = PALETTES[Math.abs(seed == null ? 0 : seed.hashCode()) % PALETTES.length];

        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);

            graphics.setPaint(new GradientPaint(0, 0, palette[0], width, height, palette[1]));
            graphics.fillRect(0, 0, width, height);

            // A few translucent circles give the flat gradient some depth.
            graphics.setColor(new Color(255, 255, 255, 28));
            for (int i = 0; i < 4; i++) {
                int diameter = width / 3 + random.nextInt(Math.max(1, width / 3));
                int x = random.nextInt(width) - diameter / 2;
                int y = random.nextInt(height) - diameter / 2;
                graphics.fill(new Ellipse2D.Double(x, y, diameter, diameter));
            }

            String initials = initialsOf(label);
            graphics.setColor(new Color(255, 255, 255, 220));
            graphics.setFont(new Font(Font.SANS_SERIF, Font.BOLD, Math.max(24, height / 4)));
            java.awt.FontMetrics metrics = graphics.getFontMetrics();
            int textWidth = metrics.stringWidth(initials);
            graphics.drawString(initials, (width - textWidth) / 2,
                    (height - metrics.getHeight()) / 2 + metrics.getAscent());
        } finally {
            graphics.dispose();
        }

        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(image, "jpg", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Unable to generate a placeholder image", e);
        }
    }

    /** Up to two initials from the label, so a card shows something recognisable. */
    private String initialsOf(String label) {
        if (label == null || label.isBlank()) {
            return "GD";
        }
        String[] words = label.trim().split("\\s+");
        StringBuilder initials = new StringBuilder();
        for (String word : words) {
            if (initials.length() == 2) {
                break;
            }
            if (!word.isEmpty() && Character.isLetter(word.charAt(0))) {
                initials.append(Character.toUpperCase(word.charAt(0)));
            }
        }
        return initials.length() == 0 ? "GD" : initials.toString();
    }
}
