package com.reconpay.websocket;

import com.reconpay.security.AuthenticatedUser;
import com.reconpay.security.JwtService;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
public class ReconPayWebSocketHandler extends TextWebSocketHandler {

    private static final String ATTR_USER_ID = "userId";

    private final JwtService jwtService;
    private final WebSocketSessionRegistry registry;

    public ReconPayWebSocketHandler(JwtService jwtService, WebSocketSessionRegistry registry) {
        this.jwtService = jwtService;
        this.registry = registry;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String token = extractToken(session);
        Optional<AuthenticatedUser> user = jwtService.verifyToken(token);
        if (user.isEmpty()) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Invalid or missing token"));
            return;
        }
        String userId = user.get().id();
        session.getAttributes().put(ATTR_USER_ID, userId);
        registry.register(userId, session);
        registry.sendToUser(userId, "connected", Map.of(
            "room", "user:" + userId,
            "userId", userId
        ));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        if (message.getPayload().contains("ping")) {
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage("{\"event\":\"pong\",\"payload\":{}}"));
                }
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Object userId = session.getAttributes().get(ATTR_USER_ID);
        if (userId instanceof String id) {
            registry.unregister(id, session);
        }
    }

    private String extractToken(WebSocketSession session) {
        URI uri = session.getUri();
        if (uri != null && uri.getRawQuery() != null) {
            for (String param : uri.getRawQuery().split("&")) {
                int eq = param.indexOf('=');
                if (eq > 0 && "token".equals(param.substring(0, eq))) {
                    return URLDecoder.decode(param.substring(eq + 1), StandardCharsets.UTF_8);
                }
            }
        }
        String authHeader = session.getHandshakeHeaders().getFirst("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7).trim();
        }
        return null;
    }
}
