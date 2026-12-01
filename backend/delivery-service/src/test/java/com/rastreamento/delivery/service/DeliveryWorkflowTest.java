package com.rastreamento.delivery.service;

import com.rastreamento.delivery.domain.entity.DeliveryOrder;
import com.rastreamento.delivery.domain.entity.DeliveryStatus;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DeliveryWorkflowTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 30, 14, 0);

    private DeliveryOrder order(DeliveryStatus status) {
        return DeliveryOrder.builder().status(status).build();
    }

    @Test
    void segueOFluxoCompletoAteAEntrega() {
        DeliveryOrder o = order(DeliveryStatus.PENDING);
        DeliveryWorkflow.apply(o, DeliveryStatus.ACCEPTED, NOW);
        DeliveryWorkflow.apply(o, DeliveryStatus.PICKED_UP, NOW.plusMinutes(5));
        DeliveryWorkflow.apply(o, DeliveryStatus.IN_TRANSIT, NOW.plusMinutes(6));
        DeliveryWorkflow.apply(o, DeliveryStatus.DELIVERED, NOW.plusMinutes(30));

        assertThat(o.getStatus()).isEqualTo(DeliveryStatus.DELIVERED);
        assertThat(o.getAcceptedAt()).isEqualTo(NOW);
        assertThat(o.getDeliveredAt()).isEqualTo(NOW.plusMinutes(30));
        assertThat(o.getUpdatedAt()).isEqualTo(NOW.plusMinutes(30));
    }

    @Test
    void naoPulaEtapas() {
        DeliveryOrder o = order(DeliveryStatus.PENDING);
        assertThatThrownBy(() -> DeliveryWorkflow.apply(o, DeliveryStatus.DELIVERED, NOW))
                .isInstanceOf(IllegalStateException.class);
        assertThat(o.getStatus()).isEqualTo(DeliveryStatus.PENDING);
    }

    @Test
    void cancelamentoSoAntesDaColeta() {
        DeliveryOrder aceita = order(DeliveryStatus.ACCEPTED);
        DeliveryWorkflow.apply(aceita, DeliveryStatus.CANCELLED, NOW);
        assertThat(aceita.getCancelledAt()).isEqualTo(NOW);

        DeliveryOrder emRota = order(DeliveryStatus.IN_TRANSIT);
        assertThatThrownBy(() -> DeliveryWorkflow.apply(emRota, DeliveryStatus.CANCELLED, NOW))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void falhaSoDepoisDaColeta() {
        DeliveryWorkflow.apply(order(DeliveryStatus.IN_TRANSIT), DeliveryStatus.FAILED, NOW);
        assertThatThrownBy(() -> DeliveryWorkflow.apply(order(DeliveryStatus.PENDING), DeliveryStatus.FAILED, NOW))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void statusFinaisNaoMudamMais() {
        for (DeliveryStatus status : new DeliveryStatus[]{DeliveryStatus.DELIVERED, DeliveryStatus.CANCELLED, DeliveryStatus.FAILED}) {
            assertThat(DeliveryWorkflow.isActive(status)).isFalse();
            assertThat(DeliveryWorkflow.allowedFrom(status)).isEmpty();
        }
        assertThat(DeliveryWorkflow.isActive(DeliveryStatus.IN_TRANSIT)).isTrue();
    }

    @Test
    void parseAceitaMinusculasERejeitaDesconhecido() {
        assertThat(DeliveryWorkflow.parse(" in_transit ")).isEqualTo(DeliveryStatus.IN_TRANSIT);
        assertThatThrownBy(() -> DeliveryWorkflow.parse("ENTREGUE"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ENTREGUE");
        assertThatThrownBy(() -> DeliveryWorkflow.parse(" "))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
