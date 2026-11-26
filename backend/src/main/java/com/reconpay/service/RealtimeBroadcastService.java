package com.reconpay.service;

import com.reconpay.websocket.WebSocketSessionRegistry;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class RealtimeBroadcastService {

    private final WebSocketSessionRegistry sessionRegistry;

    public RealtimeBroadcastService(WebSocketSessionRegistry sessionRegistry) {
        this.sessionRegistry = sessionRegistry;
    }

    public void emitAfterCommit(String userId, String event, Object payload) {
        if (TransactionSynchronizationManager.isSynchronizationActive()
            && TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    sessionRegistry.sendToUser(userId, event, payload);
                }
            });
        } else {
            sessionRegistry.sendToUser(userId, event, payload);
        }
    }
}
