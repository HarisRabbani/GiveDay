package com.giveday.notification;

import com.giveday.config.GiveDayProperties;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * Renders and sends GiveDay emails.
 *
 * <p>Delivery never fails the caller's business transaction: a mail server being down
 * must not stop a booking being accepted. Failures are logged and swallowed.
 *
 * <p>Nothing sensitive is logged — no recipient addresses beyond a redacted form, and
 * never a token, password or message body.
 */
@Component
public class EmailSender {

    private static final Logger log = LoggerFactory.getLogger(EmailSender.class);

    private final JavaMailSender mailSender;
    private final TemplateEngine templateEngine;
    private final GiveDayProperties properties;

    public EmailSender(JavaMailSender mailSender, TemplateEngine templateEngine,
                       GiveDayProperties properties) {
        this.mailSender = mailSender;
        this.templateEngine = templateEngine;
        this.properties = properties;
    }

    /**
     * Sends one templated email. Returns true when it was handed to the mail server.
     */
    public boolean send(String toAddress, String subject, String templateName, Map<String, Object> model) {
        if (!properties.email().enabled()) {
            log.debug("Email disabled; skipping '{}' to {}", subject, redact(toAddress));
            return false;
        }
        if (toAddress == null || toAddress.isBlank()) {
            return false;
        }
        try {
            Context context = new Context();
            context.setVariables(model);
            context.setVariable("subject", subject);
            context.setVariable("appUrl", properties.appUrl());
            String html = templateEngine.process("email/" + templateName, context);

            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setTo(toAddress);
            helper.setFrom(properties.email().fromAddress(), properties.email().fromName());
            helper.setSubject(subject);
            helper.setText(html, true);
            mailSender.send(message);
            log.info("Sent email '{}' to {}", subject, redact(toAddress));
            return true;
        } catch (Exception e) {
            // Deliberately broad: no email problem may propagate into a business transaction.
            log.warn("Unable to send email '{}' to {}: {}", subject, redact(toAddress), e.getMessage());
            return false;
        }
    }

    /** Logs {@code j***@example.com} rather than the full address. */
    private String redact(String address) {
        if (address == null) {
            return "unknown";
        }
        int at = address.indexOf('@');
        if (at <= 0) {
            return "***";
        }
        return address.charAt(0) + "***" + address.substring(at);
    }
}
