package com.giveday.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;

/**
 * Serves the compiled React application from the Spring Boot jar.
 *
 * <p>Any path that is not a real static file and is not an API route resolves to
 * {@code index.html}, so client-side routes such as {@code /opportunities/123}
 * survive a full page reload.
 */
@Configuration
public class SpaForwardingConfig implements WebMvcConfigurer {

    private static final String[] SERVER_OWNED_PREFIXES = {
            "api/", "actuator/", "v3/api-docs", "swagger-ui"
    };

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String resourcePath, Resource location) throws IOException {
                        for (String prefix : SERVER_OWNED_PREFIXES) {
                            if (resourcePath.startsWith(prefix)) {
                                return null;
                            }
                        }
                        Resource requested = location.createRelative(resourcePath);
                        if (requested.exists() && requested.isReadable()) {
                            return requested;
                        }
                        ClassPathResource indexHtml = new ClassPathResource("static/index.html");
                        return indexHtml.exists() ? indexHtml : null;
                    }
                });
    }

    /** Exposes a UTC clock so scheduled jobs and demo seeding are testable. */
    @Bean
    public java.time.Clock clock() {
        return java.time.Clock.systemUTC();
    }
}
