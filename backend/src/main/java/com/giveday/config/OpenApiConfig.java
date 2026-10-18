package com.giveday.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class OpenApiConfig {

    private final GiveDayProperties properties;

    public OpenApiConfig(GiveDayProperties properties) {
        this.properties = properties;
    }

    @Bean
    public OpenAPI giveDayOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("GiveDay API")
                        .version("1.0.0")
                        .description("""
                                REST API for GiveDay, a UK volunteering marketplace.

                                Authentication uses a same-origin session cookie. Sign in via
                                `POST /api/auth/login`; the response sets the `GIVEDAY_SESSION`
                                cookie. Mutating requests additionally require the CSRF token
                                from the `XSRF-TOKEN` cookie to be echoed in the `X-XSRF-TOKEN`
                                header. Call `GET /api/auth/csrf` to obtain one.

                                Errors follow RFC 9457 (`application/problem+json`) and carry a
                                machine-readable `code`; validation failures include an `errors`
                                array of `{field, message}`.
                                """)
                        .contact(new Contact().name("GiveDay"))
                        .license(new License().name("Proprietary")))
                .servers(List.of(new Server().url(properties.appUrl()).description("GiveDay")))
                .components(new Components()
                        .addSecuritySchemes("sessionCookie", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY)
                                .in(SecurityScheme.In.COOKIE)
                                .name("GIVEDAY_SESSION")
                                .description("Session cookie issued by POST /api/auth/login")));
    }
}
