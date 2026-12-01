package com.rastreamento.delivery.web.controller;

import com.rastreamento.delivery.domain.entity.DeliveryOrder;
import com.rastreamento.delivery.domain.entity.DeliveryStatus;
import com.rastreamento.delivery.infrastructure.kafka.DeliveryEventProducer;
import com.rastreamento.delivery.service.DeliveryWorkflow;
import com.rastreamento.delivery.service.EtaCalculatorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/v1/orders")
public class DeliveryController {

    private static final Logger log = LoggerFactory.getLogger(DeliveryController.class);
    private final DeliveryEventProducer deliveryEventProducer;
    private final EtaCalculatorService etaCalculatorService;
    private final Map<UUID, DeliveryOrder> mockDatabase = new ConcurrentHashMap<>();

    public DeliveryController(DeliveryEventProducer deliveryEventProducer, EtaCalculatorService etaCalculatorService) {
        this.deliveryEventProducer = deliveryEventProducer;
        this.etaCalculatorService = etaCalculatorService;
        initMockData();
    }

    /** Pedidos de demonstração em São Paulo, cobrindo todos os momentos do ciclo de entrega. */
    private void initMockData() {
        LocalDateTime now = LocalDateTime.now();
        seed(1, DeliveryStatus.IN_TRANSIT, "Ana Ribeiro", "Carlos Silva",
                "Av. Paulista, 1578 - Bela Vista", -23.561684, -46.655981,
                "R. Oscar Freire, 950 - Jardins", -23.568200, -46.667500, now.minusMinutes(42));
        seed(2, DeliveryStatus.IN_TRANSIT, "Marcos Lima", "Juliana Prado",
                "R. Augusta, 1500 - Consolação", -23.556000, -46.659000,
                "R. Fradique Coutinho, 800 - Pinheiros", -23.560000, -46.687000, now.minusMinutes(35));
        seed(3, DeliveryStatus.PICKED_UP, "Beatriz Alves", "Rafael Nunes",
                "Av. Rebouças, 3970 - Pinheiros", -23.572900, -46.696000,
                "Av. Brig. Faria Lima, 2232 - Jardim Paulistano", -23.578500, -46.687000, now.minusMinutes(28));
        seed(4, DeliveryStatus.ACCEPTED, "Paula Mendes", "Diego Santos",
                "R. Pedro Cristi, 89 - Pinheiros", -23.566000, -46.693000,
                "R. dos Pinheiros, 1000 - Pinheiros", -23.570000, -46.686000, now.minusMinutes(15));
        seed(5, DeliveryStatus.PENDING, "Lucas Ferreira", null,
                "Av. Paulista, 2064 - Consolação", -23.557000, -46.662000,
                "Al. Santos, 1200 - Cerqueira César", -23.564000, -46.656000, now.minusMinutes(6));
        seed(6, DeliveryStatus.DELIVERED, "Renata Costa", "Carlos Silva",
                "R. Haddock Lobo, 595 - Cerqueira César", -23.559000, -46.665000,
                "R. Bela Cintra, 1800 - Jardins", -23.560000, -46.671000, now.minusMinutes(95));
        seed(7, DeliveryStatus.CANCELLED, "Felipe Rocha", null,
                "Av. Rebouças, 1200 - Pinheiros", -23.564000, -46.674000,
                "R. Teodoro Sampaio, 2000 - Pinheiros", -23.564000, -46.690000, now.minusMinutes(70));
    }

    private void seed(int n, DeliveryStatus status, String customer, String deliverer,
                      String origin, double originLat, double originLng,
                      String dest, double destLat, double destLng, LocalDateTime createdAt) {
        String suffix = String.format("%012d", n);
        UUID id = UUID.fromString("d100e840-0000-4000-a000-" + suffix);
        DeliveryOrder order = DeliveryOrder.builder()
                .id(id)
                .customerId(UUID.fromString("c100e840-0000-4000-a000-" + suffix))
                .delivererId(deliverer == null ? null : UUID.fromString("a200e840-0000-4000-a000-" + suffix))
                .customerName(customer)
                .delivererName(deliverer)
                .status(status)
                .originAddress(origin)
                .originLat(originLat)
                .originLng(originLng)
                .destAddress(dest)
                .destLat(destLat)
                .destLng(destLng)
                .createdAt(createdAt)
                .updatedAt(createdAt)
                .acceptedAt(status == DeliveryStatus.PENDING || deliverer == null ? null : createdAt.plusMinutes(3))
                .deliveredAt(status == DeliveryStatus.DELIVERED ? createdAt.plusMinutes(32) : null)
                .cancelledAt(status == DeliveryStatus.CANCELLED ? createdAt.plusMinutes(4) : null)
                .build();
        mockDatabase.put(id, order);
    }

    @GetMapping
    public ResponseEntity<List<DeliveryOrder>> listOrders() {
        List<DeliveryOrder> orders = new ArrayList<>(mockDatabase.values());
        orders.sort(Comparator.comparing(DeliveryOrder::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())));
        return ResponseEntity.ok(orders);
    }

    @GetMapping("/{id}")
    public ResponseEntity<DeliveryOrder> getOrder(@PathVariable UUID id) {
        return ResponseEntity.ok(find(id));
    }

    @PostMapping("/{id}/status")
    public ResponseEntity<DeliveryOrder> updateStatus(@PathVariable UUID id, @RequestParam String status) {
        DeliveryOrder order = find(id);
        DeliveryStatus target = DeliveryWorkflow.parse(status);
        String oldStatus = order.getStatus().name();
        DeliveryWorkflow.apply(order, target, LocalDateTime.now());
        log.info("[Delivery] Pedido {} mudou de {} para {}", id, oldStatus, target);
        deliveryEventProducer.publishStatusChanged(id, order.getDelivererId(), oldStatus, target.name());
        return ResponseEntity.ok(order);
    }

    /**
     * ETA até o destino. Usa a posição atual do entregador quando informada (lat/lng);
     * sem ela, estima a partir do ponto de coleta.
     */
    @GetMapping("/{id}/eta")
    public ResponseEntity<Map<String, Object>> getDeliveryEta(@PathVariable UUID id,
                                                              @RequestParam(required = false) Double lat,
                                                              @RequestParam(required = false) Double lng) {
        DeliveryOrder order = find(id);
        Map<String, Object> result = new HashMap<>();
        result.put("deliveryId", id);
        result.put("status", order.getStatus());

        boolean hasRoute = order.getDestLat() != null && order.getDestLng() != null
                && order.getOriginLat() != null && order.getOriginLng() != null;
        if (!DeliveryWorkflow.isActive(order.getStatus()) || !hasRoute) {
            result.put("estimatedMinutes", null);
            return ResponseEntity.ok(result);
        }

        boolean live = lat != null && lng != null;
        double fromLat = live ? lat : order.getOriginLat();
        double fromLng = live ? lng : order.getOriginLng();
        EtaCalculatorService.EtaResult eta = etaCalculatorService.calculateDynamicEta(fromLat, fromLng, order.getDestLat(), order.getDestLng());
        result.put("estimatedMinutes", eta.getEstimatedMinutes());
        result.put("estimatedArrivalTime", eta.getEstimatedArrivalTime());
        result.put("trafficCondition", eta.getTrafficCondition());
        result.put("basedOn", live ? "LIVE_POSITION" : "ORIGIN");
        return ResponseEntity.ok(result);
    }

    @GetMapping("/fleet-metrics")
    public ResponseEntity<Map<String, Object>> getFleetMetrics(@RequestParam(defaultValue = "tenant-logistics-01") String tenantId) {
        com.rastreamento.delivery.service.FleetMeteringService meteringService = new com.rastreamento.delivery.service.FleetMeteringService();
        Map<String, Object> metrics = meteringService.calculateFleetCost(tenantId, 142.8);
        return ResponseEntity.ok(metrics);
    }

    private DeliveryOrder find(UUID id) {
        DeliveryOrder order = mockDatabase.get(id);
        if (order == null) {
            throw new NoSuchElementException("Entrega " + id + " não encontrada.");
        }
        return order;
    }
}
