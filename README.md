# Node-RED nodes for Kontrolojik Device; RelexBox

<https://github.com/Kontrolojik/node-red-carbon-relexbox>

Device has;

- 8 relays with status & control,
- 8 inputs with status,
- 4 groups with control,
- 16 presets with control

This package has several nodes;

- carbon-relexboxl-config
  - Main configuration node, set ip address and port (default: 13013).
- carbon-relexboxl-input
  - Select the input number for this node, it will display related input status.
- carbon-relexboxl-relay
  - Select the relay number for this node, it will display related relay status, and let you control state.
- carbon-relexboxl-relay-on
  - Select the relay number for this node, it will let you set state to ON.
- carbon-relexboxl-relay-off
  - Select the relay number for this node, it will let you set state to OFF.
- carbon-relexboxl-relay-toggle
  - Select the relay number for this node, it will let you toggle state.
- carbon-relexboxl-group-on
  - Select the group number for this node, it will let you set group relay states to ON.
- carbon-relexboxl-group-off
  - Select the group number for this node, it will let you set group relay states to OFF.
- carbon-relexboxl-preset
  - Select the preset number for this node, it will let you call state of all relays in the preset.

Examples directory contains flows of each node.
