package com.rastreamento.gateway.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cloud.gateway.filter.GatewayFilter;
import org.springframework.cloud.gateway.filter.factory.AbstractGatewayFilterFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@Component
public class JwtAuthFilter extends AbstractGatewayFilterFactory<JwtAuthFilter.Config> {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthFilter.class);
    private static final String WEBSOCKET_PATH = "/ws-tracking";

    public static class Config {
        // Configurações personalizáveis se necessário
    }

    public JwtAuthFilter() {
        super(Config.class);
    }

    @Override
    public GatewayFilter apply(Config config) {
        return (exchange, chain) -> {
            ServerHttpRequest request = exchange.getRequest();

            // O navegador não envia cabeçalhos no handshake do WebSocket/SockJS:
            // só nesse caminho o token pode vir na query (?access_token=...).
            String queryToken = request.getQueryParams().getFirst("access_token");
            if (!request.getHeaders().containsKey(HttpHeaders.AUTHORIZATION)
                    && request.getPath().value().startsWith(WEBSOCKET_PATH)
                    && queryToken != null && !queryToken.isBlank()) {
                ServerHttpRequest withHeader = request.mutate()
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + queryToken)
                        .build();
                return chain.filter(exchange.mutate().request(withHeader).build());
            }

            if (!request.getHeaders().containsKey(HttpHeaders.AUTHORIZATION)) {
                log.warn("[Gateway] Requisição bloqueada: cabeçalho Authorization ausente");
                return onError(exchange, "Cabeçalho Authorization ausente", HttpStatus.UNAUTHORIZED);
            }

            String authHeader = request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
            if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                log.warn("[Gateway] Requisição bloqueada: formato de token inválido");
                return onError(exchange, "Formato de token Bearer inválido", HttpStatus.UNAUTHORIZED);
            }

            String token = authHeader.substring(7);
            if (token.isEmpty()) {
                return onError(exchange, "Token JWT vazio", HttpStatus.UNAUTHORIZED);
            }

            // Repassa o token para os serviços downstream
            return chain.filter(exchange);
        };
    }

    private Mono<Void> onError(ServerWebExchange exchange, String err, HttpStatus httpStatus) {
        exchange.getResponse().setStatusCode(httpStatus);
        exchange.getResponse().getHeaders().add("Content-Type", "application/json");
        String body = String.format("{\"error\":\"Unauthorized\",\"message\":\"%s\"}", err);
        return exchange.getResponse().writeWith(
                Mono.just(exchange.getResponse().bufferFactory().wrap(body.getBytes()))
        );
    }
}
