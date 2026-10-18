package com.giveday;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.util.Arrays;

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class GiveDayApplication {

    /**
     * Bare command line flag that enables demo data creation, for example:
     * {@code java -jar giveday.jar --create-with-dummy-data}.
     */
    public static final String DUMMY_DATA_FLAG = "--create-with-dummy-data";

    static final String DUMMY_DATA_PROPERTY_ARG = "--giveday.demo-data.enabled=true";

    public static void main(String[] args) {
        SpringApplication.run(GiveDayApplication.class, translateDummyDataFlag(args));
    }

    /**
     * Spring only binds {@code --key=value} command line pairs, so the bare flag is
     * rewritten into the property form. Command line arguments sit near the top of the
     * property precedence order, which means the flag reliably overrides the
     * {@code false} default declared in {@code application.yml}.
     *
     * <p>The equivalent {@code CREATE_WITH_DUMMY_DATA=true} environment variable is bound
     * separately by the relaxed property mapping in {@code application.yml}.
     */
    static String[] translateDummyDataFlag(String[] args) {
        if (args == null) {
            return new String[] {};
        }
        if (!Arrays.asList(args).contains(DUMMY_DATA_FLAG)) {
            return args;
        }
        return Arrays.stream(args)
                .map(arg -> DUMMY_DATA_FLAG.equals(arg) ? DUMMY_DATA_PROPERTY_ARG : arg)
                .toArray(String[]::new);
    }
}
