package com.reconpay.service;

import com.reconpay.domain.enums.OtpPurpose;

public interface OtpMessageSender {

    String providerName();

    void sendOtp(String phone, OtpPurpose purpose, String code, long ttlSeconds);
}
