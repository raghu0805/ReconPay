package com.reconpay.security;

public record AuthenticatedUser(
    String id,
    String phone,
    String upiId
) {}
