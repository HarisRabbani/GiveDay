package com.giveday.service;

/**
 * The password policy every account password must satisfy.
 *
 * <p>Enforced twice: {@code @Size(min = MIN_LENGTH)} on the request DTOs (so a violation
 * is reported as a normal validation error), and again here in the service layer, since
 * Bean Validation can be bypassed by anything that does not go through the annotated
 * entry point (a test, a future internal caller, and so on).
 */
public final class PasswordPolicy {

    public static final int MIN_LENGTH = 10;

    private PasswordPolicy() {
    }

    public static boolean isValid(String password) {
        return password != null && password.length() >= MIN_LENGTH;
    }
}
