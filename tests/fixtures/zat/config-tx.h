// SYNTHETIC config.h fixture for check-sync tests. Same #define layout as the firmware, invented values.
#pragma once

// Air-rate level table (comment, parsed by check-sync):
//   0: SF11/125k  336 bps     4: SF8/500k   10417 bps
//   1: SF11/250k 1075 bps     5: SF7/500k   18229 bps
//   2: SF11/500k 2148 bps     6: SF6/500k   37500 bps
//   3: SF8/250k  6250 bps     7: SF5/500k   62500 bps
#ifndef LR22_LEVEL
#define LR22_LEVEL          "3"
#endif
#ifndef LR22_CHANNEL
#define LR22_CHANNEL        "41"
#endif
#ifndef LR22_POWER_DBM
#define LR22_POWER_DBM      "20"
#endif
#ifndef NETWORK_ID
#define NETWORK_ID          0xA101
#endif
#define TX_PERIOD_MS        5000UL   // transmitter period
#define MQTT_BASE_TOPIC     "p1lora"
#define TEST_MODE           0
