// MQTT topics used by the receiver (P1LoRaReceiver/P1LoRaReceiver.ino). The transmitter has no MQTT
// code: its config.h defines MQTT_BASE_TOPIC and HA_DISCOVERY_PREFIX but nothing publishes them.
// The base is p1lora/<network id in lowercase hex>; the default NETWORK_ID 0xA101 gives p1lora/a101.
// All publishes use QoS 0 because PubSubClient publishes and subscribes at QoS 0 only.
import type { MqttTopic } from './types'
import { ENTITIES } from './entities'

const BASE = 'p1lora/a101'
const NODE_ID = 'p1lora_a101'
const DISCOVERY = 'homeassistant'
const INO = 'P1LoRaReceiver/P1LoRaReceiver.ino'

const fixed: MqttTopic[] = [
  {
    topic: `${BASE}/bridge`,
    direction: 'publish',
    retained: true,
    qos: 0,
    description:
      'Availability of the receiver. "online" after connect and every 30 s; the broker publishes the last-will "offline" if the receiver drops.',
    source: `${INO}:182`,
  },
  {
    topic: `${BASE}/meter`,
    direction: 'publish',
    retained: true,
    qos: 0,
    description:
      'Availability of meter data: "online" while packets with P1 data arrive, "offline" after 20 s without them (METER_TIMEOUT_MS).',
    source: `${INO}:159`,
  },
  {
    topic: `${BASE}/link`,
    direction: 'publish',
    retained: true,
    qos: 0,
    description:
      'LoRa link state: "ON" while packets arrive, "OFF" after 75 s without any packet. Feeds the LoRa link binary sensor.',
    source: `${INO}:160`,
  },
  {
    topic: `${DISCOVERY}/status`,
    direction: 'subscribe',
    retained: false,
    qos: 0,
    description:
      'Home Assistant birth/status topic. A payload of "online" makes the receiver republish all discovery configs.',
    source: `${INO}:183`,
  },
  {
    topic: `${DISCOVERY}/binary_sensor/${NODE_ID}/link/config`,
    direction: 'publish',
    retained: true,
    qos: 0,
    description: 'Discovery config for the LoRa link binary_sensor (connectivity, diagnostic).',
    source: `${INO}:152`,
  },
]

// One state topic per entity (publish(e.key) in publishReading and handlePacket) and one discovery
// config per entity (publishDiscovery). Generated from ENTITIES so the keys cannot drift.
const perEntity: MqttTopic[] = ENTITIES.filter((e) => e.kind === 'sensor').flatMap((e) => [
  {
    topic: `${BASE}/${e.key}`,
    direction: 'publish' as const,
    retained: true,
    qos: 0 as const,
    description: `State of "${e.name}". Retained so Home Assistant gets the last value after a restart.`,
    source: `${INO}:214`,
  },
  {
    topic: `${DISCOVERY}/sensor/${NODE_ID}/${e.key}/config`,
    direction: 'publish' as const,
    retained: true,
    qos: 0 as const,
    description: `Home Assistant discovery config for sensor "${e.name}".`,
    source: `${INO}:126`,
  },
])

export const MQTT_TOPICS: MqttTopic[] = [...fixed, ...perEntity]
