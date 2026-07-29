package com.patchflow.util;

/** Shared phone-number format check, reused wherever a phone value is accepted from a client. */
public final class PhoneValidation {

    public static final String INVALID_MESSAGE = "Phone number must be exactly 10 digits.";

    private PhoneValidation() {
    }

    /** A blank/null phone is allowed (field stays optional); a non-empty one must be exactly 10 digits. */
    public static boolean isValid(String phone) {
        return phone == null || phone.isBlank() || phone.matches("\\d{10}");
    }
}
