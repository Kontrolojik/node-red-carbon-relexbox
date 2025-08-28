

module.exports = function(RED) {
    // Configuration node
    function RelexBoxConfigNode(n) {
        const net = require('net');
        
        RED.nodes.createNode(this, n);
        this.name = n.name;
        this.host = n.host || 'localhost';
        this.port = n.port || 13013;
        this.settings = n.settings || {};
        this.debug = n.debug;
        this.debugtcp = n.debugtcp || false;
        
        let node_config = this;

        // Initialize instance-specific arrays
        let inputs = new Array(8).fill(false);
        let relays = new Array(8).fill(false);
		let globalContext = this.context().global;
		var Context_inputs = n.name + "_" + "inputs";
		var Context_relays = n.name + "_" + "relays";
		globalContext.set(Context_inputs,inputs);
		globalContext.set(Context_relays,relays);
        let old_inputs = new Array(8).fill(false);
        let old_relays = new Array(8).fill(false);
		

        // Create instance-specific client manager
        this.clientManager = {
            //client: null,
            config: null,
            listeners: new Set(),
            //reconnectTimeout: null,
            reconnectAttempts: 0,
            maxReconnectAttempts: 60,
            reconnectDelay: 2000,
            //pingTimeout: null,
            pingDelay: 50000,
            socketTimeoutDelay: 75000,
            guardTimeoutDelay: 5000,

            connection: null,   // {attempting: false, reconnectTimeoutId: null, pingTimeoutId: null, socket: null}
            done: null,
            msg: null, // for throwing errors mainly;

            shouldDebug: false,
            
            createClient(config) {
                if (!config || !config.host || !config.port) {
                    //this.notifyListeners('error', new Error("Invalid configuration: host and port are required"));
                    node_config.error("Invalid configuration: host and port are required");
                    return;
                }

                this.config = config;
                this.shouldDebug = config.debugtcp;
                //this.debugtcp = config.debugtcp;
                node_config.warn("Should debug tcp: " + this.shouldDebug);
                this.nodeConnect();
            },


            _setupSocketEventHandlers(socket) {

                socket.on('data', (data) => {
                    //this.connection.attempting = false;
                    this.handleData(data);
                    if(this.connection && this.connection.guardTimeoutId){
                        clearTimeout(this.connection.guardTimeoutId);
                        this.connection.guardTimeoutId = null;
                    }
                });

                socket.on('connect', () => {
                    //this.connection.attempting = false;
                    this.connection.retries = 0;
                    try {
                        const command = `::CMD_STAT\n`;
                        if (!this.write(command)) {
                            //this.notifyListeners('error', new Error("Failed to write command to RelexBox"));
                            if(this.shouldDebug === true)
                                node_config.error("Failed to write command to RelexBox");
                        }
                        this.notifyListeners('connect');
                    } catch (error) {
                        //this.notifyListeners('error', new Error("Error getting initial states: " + error.message));
                        if(this.shouldDebug === true)
                            node_config.error("Error getting initial states: " + error.message);
                    }  
                });

                socket.on('close', () => {
                    this.notifyListeners('close');
                    if (this.connection) {
                        //this.connection.attempting = false;
                        this._retryConnect();
                    } else {
                        if(this.shouldDebug === true)
                            node_config.warn("Connection already closed when closing socket");
                    }
                });

                socket.on('error', (err) => {            
                    this.notifyListeners('close');
                    if (this.connection) {
                        //this.connection.attempting = false;
                        if(this.shouldDebug === true)
                            node_config.error(`!!! Socket error: ${err.message}`);
                        
                        this._destroySocket();
                        this._retryConnect();
                    } else {
                        if(this.shouldDebug === true)
                            node_config.error("Socket error: " + err.message);
                        // connection gone, probably due to close so we bail out
                        //this.status({ fill: "blue", shape: "ring", text: "closed" });
                    }
                });

                socket.on('timeout', () => {
                    this.notifyListeners('close');
                    if (this.connection) {
                        if(this.shouldDebug === true)
                            node_config.warn("Connection timed out");
                        //this.connection.attempting = false;
                        this._retryConnect();
                    } else {
                        if(this.shouldDebug === true)
                            node_config.warn("Connection already timed out");
                    }
                }); 
            },

            _retryConnect() {
                if (this.connection) {
                    if (!this.connection.reconnectTimeoutId) {
                        this.connection.reconnectTimeoutId = setTimeout(() => {
                            if (this.connection) { // connection might been closed in the meantime 
                                this.connection.retries++;
                                this.notifyListeners('reconnecting', this.connection.retries);
                                this._doConnect();
                            }
                        }, this.reconnectDelay);
                    } else {
                        //this.logger.debug("Retry already in progress");
                        if(this.shouldDebug === true)
                            node_config.warn("Retry already in progress");
                    }
                    if(this.connection.pingTimeoutId){
                        clearInterval(this.connection.pingTimeoutId);
                        this.connection.pingTimeoutId = null;
                    }
                }
            },

            _doConnect() {
                this.connection.reconnectTimeoutId = null;
                if(this.connection.pingTimeoutId){
                    clearInterval(this.connection.pingTimeoutId);
                    this.connection.pingTimeoutId = null;
                }
                if(this.connection.guardTimeoutId){
                    clearTimeout(this.connection.guardTimeoutId);
                    this.connection.guardTimeoutId = null;
                }
                if (this.connection.socket) {
                    this._destroySocket();
                }
                /*
                this.connection.socket = net.createConnection(config.port, config.host, () => {
                    node_config.warn("Connected to RelexBox at " + config.host + ":" + config.port);
                });
                */
                this.connection.socket = new net.Socket();
                this.connection.socket.setTimeout(this.socketTimeoutDelay);
                this.connection.socket.connect(this.config.port, this.config.host);
                this._setupSocketEventHandlers(this.connection.socket);
            },

            _destroySocket() {
                if (this.connection && this.connection.socket) {
                    if(this.connection.pingTimeoutId){
                        clearInterval(this.connection.pingTimeoutId);
                        this.connection.pingTimeoutId = null;
                    }
                    if(this.connection.guardTimeoutId){
                        clearTimeout(this.connection.guardTimeoutId);
                        this.connection.guardTimeoutId = null;
                    }
                    this.connection.socket.destroy();
                    this.connection.socket = null;
                }
            },

            nodeConnect() {
                try {
                    if (this.connection !== null) {
                        if(this.shouldDebug === true)
                            node_config.warn("Connection already exists");
                    }// {attempting: false, reconnectTimeoutId: null, pingTimeoutId: null, socket: null}
                    this.connection = {attempting: false, retries:0, reconnectTimeoutId: null, pingTimeoutId: null, guardTimeoutId: null, socket: null};
                    this._doConnect();
                } catch (error) {
                    this.notifyListeners('connectionFailed');
                }
            },
            
            doDestroy() {
                try {
                    if (this.connection && this.connection.socket) {
                        clearTimeout(this.connection.retryTimeoutId);
                        clearInterval(this.connection.pingTimeoutId);
                        this.connection.socket.destroy();
                        this.connection = null;
                    }
                } catch (error) {
                    this.notifyListeners('connectionFailed');
                }
            },


            startPingTimer() {
                if (this.connection && this.connection.socket) {
                    if(this.connection.pingTimeoutId){
                        clearInterval(this.connection.pingTimeoutId);
                        this.connection.pingTimeoutId = null;
                    }
                    if(this.connection.guardTimeoutId){
                        clearTimeout(this.connection.guardTimeoutId);
                        this.connection.guardTimeoutId = null;
                    }
                    this.connection.pingTimeoutId = setInterval(() => {
                        const command = `PING\r`;
                        if (!this.write(command)) {
                            //this.notifyListeners('error', new Error("Failed to write command to RelexBox"));
                            if(this.shouldDebug === true)
                                node_config.error("Failed to write command to RelexBox");
                        }
                        else{
                            // Set a guard timeout to ensure we get a response
                            this.connection.guardTimeoutId = setTimeout(() => {
                                if(this.shouldDebug === true)
                                    node_config.warn("Ping response not received in time, reconnecting...");
                                this._destroySocket();
                                this._retryConnect();
                            }, this.guardTimeoutDelay);
                        }        
                    }, this.pingDelay);
                }
            },

            addListener(node) {
                this.listeners.add(node);
                if (this.connection && this.connection.socket) {
                    node.status(this.connection.socket.connecting ? 
                        {fill:"yellow", shape:"ring", text:"connecting"} :
                        {fill:"green", shape:"dot", text:"connected"});
                }
            },

            removeListener(node) {
                this.listeners.delete(node);
            },

            notifyListeners(event,data) {
                this.listeners.forEach(node => {
                    switch(event) {
                        case 'connect':
                            node.status({fill:"green", shape:"dot", text:"connected"});
                            break;
                        case 'error':
                            node.status({fill:"red", shape:"ring", text:"error"});
                            node.error("RelexBox error: " + data.message);
                            break;
                        case 'close':
                            node.status({fill:"red", shape:"ring", text:"disconnected"});
                            break;
                        case 'reconnecting':
                            node.status({fill:"yellow", shape:"ring", text:`reconnecting (${data})`});
                            break;
                        case 'connectionFailed':
                            node.status({fill:"red", shape:"ring", text:"connection failed"});
                            node.error("Max reconnection attempts reached. Please check your connection settings.");
                            break;
                        case 'statesRelays':
                            if (typeof node.statesRelays === 'function') {
                                node.statesRelays();
                            }
                            break;
                        case 'statesInputs':
                            if (typeof node.statesInputs === 'function') {
                                node.statesInputs();
                            }
                            break;
                        case 'debug':
                            node.warn(data);
                            break;
                    }
                });
            },

            // Handle incoming data
            handleData(data) {
                var msg = { payload: data.toString() };
                //this.notifyListeners('debug',msg.payload);
                try {
                    var dataReceived = msg.payload;
                    var validMsg = dataReceived.search("##RELAYS: ");
                    if (validMsg != -1) {
                        var shouldProcess = false;
                        var indexStart = validMsg + 10;
                        var indexEnd = indexStart + 8;
                        var temp = dataReceived.substring(indexStart, indexEnd);
                        if(temp.length >= 8){
                            //this.notifyListeners('debug',("Relays data: " + temp));
							let relayArray = globalContext.get(Context_relays);
                            for(var i = 0; i < 8; i++) {
                                var valTemp = parseInt(temp.charAt(i));
                                //this.notifyListeners('debug',("Relay" + i + ": " + valTemp));
                                if (!isNaN(valTemp)) {
                                    const state = valTemp === 1;
                                    //this.notifyListeners('debug',("State" + i + ": " + state));
                                    relayArray[i] = state;	
                                    if(old_relays[i] != state){
                                        old_relays[i] = state;
                                        shouldProcess = true;
                                    }
                                }
                            }
							if(shouldProcess === true){ 
                                //this.notifyListeners('debug',(Context_relays + ": " + relayArray));
                                if(this.shouldDebug === true)
                                    node_config.warn(Context_relays + ": " + relayArray);
                                globalContext.set(Context_relays,relayArray);
							    //this.notifyListeners('data');
                                this.notifyListeners('statesRelays');  
                            }   
                        } 
                    }
					
                    validMsg = dataReceived.search("##INPUTS: ");
                    if (validMsg != -1) {
                        var shouldProcess = false;
                        var indexStart = validMsg + 10;
                        var indexEnd = indexStart + 8;
                        var temp = dataReceived.substring(indexStart, indexEnd);
                        if(temp.length >= 8){
                            //this.notifyListeners('debug',("Inputs data: " + temp));
                            let inputArray = globalContext.get(Context_inputs);
                            for(var i = 0; i < 8; i++) {
                                var valTemp = parseInt(temp.charAt(i));
                                //this.notifyListeners('debug',("Input" + i + ": " + valTemp));
                                if (!isNaN(valTemp)) {
                                    const state = valTemp === 1;
                                    inputArray[i] = state;		
                                    if(old_inputs[i] != state){
                                        old_inputs[i] = state;
                                        shouldProcess = true;
                                    }
                                    //this.notifyListeners('debug',("State" + i + ": " + state + " - " + shouldProcess));
                                }
                            }		
                            if(shouldProcess === true){ 
                                //this.notifyListeners('debug',(Context_inputs + ": " + inputArray));
                                if(this.shouldDebug === true)
                                    node_config.warn(Context_inputs + ": " + inputArray);
                                globalContext.set(Context_inputs,inputArray);
                                //this.notifyListeners('data');
                                this.notifyListeners('statesInputs'); 
                            }   
                        } 
                    }

                } catch (error) {
                    //this.notifyListeners('error', new Error("Error processing data: " + error.message));
                    if(this.shouldDebug === true)
                        node_config.error("Error processing data: " + error.message);
                }
            },

            write(data) {
                 try {
                    if (this.connection && this.connection.socket) {
                        this.connection.socket.write(data);
                        this.startPingTimer();
                        return true;
                    }
                    else{
                        return false;
                    }
                } catch (error) {
                    //this.notifyListeners('error', new Error("Error getting initial states: " + error.message));
                    this._destroySocket();
                    this._retryConnection();
                    return false;
                }
            },

            close() {
                if (this.connection) {
                    if(this.connection.pingTimeoutId){
                        clearInterval(this.connection.pingTimeoutId);
                        this.connection.pingTimeoutId = null;
                    }
                    if(this.connection.retryTimeoutId){
                        clearTimeout(this.connection.retryTimeoutId);
                        this.connection.retryTimeoutId = null;
                    }

                    if(this.connection.socket){
                        this.connection.socket.end(() => {
                            this.connection = null;
                            if(this.shouldDebug === true)
                                node_config.warn(`Connection closed.`);
                        });
                    }
                }
            }
        };

        // Create or update client when config changes
        if (this.host && this.port) {
            this.clientManager.createClient({
                host: this.host,
                port: this.port,
                debugtcp: this.debugtcp
            });
        }

        // Clean up on close
        this.on('close', () => {
            if (this.clientManager) {
                this.clientManager.close();
            }
        });
    }
    RED.nodes.registerType("carbon-relexbox-config", RelexBoxConfigNode);
} 