package com.rastreamento.delivery.service;

import com.rastreamento.delivery.domain.entity.DeliveryOrder;
import com.rastreamento.delivery.domain.entity.DeliveryStatus;

import java.time.LocalDateTime;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import static com.rastreamento.delivery.domain.entity.DeliveryStatus.*;

/**
 * Regras de transição de status de uma entrega.
 * PENDING → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED;
 * cancelamento só antes da coleta; falha só depois da coleta.
 */
public final class DeliveryWorkflow {

    private static final Map<DeliveryStatus, Set<DeliveryStatus>> NEXT = new EnumMap<>(DeliveryStatus.class);

    static {
        NEXT.put(PENDING, EnumSet.of(ACCEPTED, CANCELLED));
        NEXT.put(ACCEPTED, EnumSet.of(PICKED_UP, CANCELLED));
        NEXT.put(PICKED_UP, EnumSet.of(IN_TRANSIT, FAILED));
        NEXT.put(IN_TRANSIT, EnumSet.of(DELIVERED, FAILED));
        NEXT.put(DELIVERED, EnumSet.noneOf(DeliveryStatus.class));
        NEXT.put(CANCELLED, EnumSet.noneOf(DeliveryStatus.class));
        NEXT.put(FAILED, EnumSet.noneOf(DeliveryStatus.class));
    }

    private DeliveryWorkflow() {
    }

    /** Converte o texto recebido na API em status, com mensagem clara se for desconhecido. */
    public static DeliveryStatus parse(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Informe o novo status da entrega.");
        }
        try {
            return DeliveryStatus.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Status desconhecido: " + raw);
        }
    }

    public static Set<DeliveryStatus> allowedFrom(DeliveryStatus current) {
        return NEXT.getOrDefault(current, EnumSet.noneOf(DeliveryStatus.class));
    }

    /** Aplica a transição no pedido, registrando os horários do ciclo de vida. */
    public static DeliveryOrder apply(DeliveryOrder order, DeliveryStatus target, LocalDateTime now) {
        DeliveryStatus current = order.getStatus();
        if (!allowedFrom(current).contains(target)) {
            throw new IllegalStateException("Não é possível mudar a entrega de " + current + " para " + target + ".");
        }
        order.setStatus(target);
        order.setUpdatedAt(now);
        switch (target) {
            case ACCEPTED -> order.setAcceptedAt(now);
            case DELIVERED -> order.setDeliveredAt(now);
            case CANCELLED -> order.setCancelledAt(now);
            default -> { }
        }
        return order;
    }

    /** Entregas que ainda podem ter um ETA (não terminaram). */
    public static boolean isActive(DeliveryStatus status) {
        return !allowedFrom(status).isEmpty();
    }
}
