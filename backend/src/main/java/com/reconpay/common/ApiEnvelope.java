package com.reconpay.common;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiEnvelope<T>(
    boolean success,
    String message,
    T data,
    ErrorDetail error
) {
    public static <T> ApiEnvelope<T> ok(String message, T data) {
        return new ApiEnvelope<>(true, message, data, null);
    }

    public static <T> ApiEnvelope<T> fail(String code, String message, Object details) {
        return new ApiEnvelope<>(false, message, null, new ErrorDetail(code, message, details));
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ErrorDetail(
        String code,
        String message,
        Object details
    ) {}
}
