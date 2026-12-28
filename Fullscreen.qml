import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io

// Listens for a browser. Only while one has a YouTube or Twitch video to talk about is
// Movement.qml there: its window keeps a few hundred MB of pictures in the GPU.
Item {
    id: root

    // Lets the browsers reach this plugin, and tells Hyprland to leave their fullscreen to it (see setup).
    // A reload of Hyprland's settings forgets the second.
    readonly property string folder: Qt.resolvedUrl(".").toString().replace("file://", "").replace(/\/$/, "")
    Process {
        id: setup
        command: ["bash", root.folder + "/setup"]
        running: true
    }
    Connections {
        target: Hyprland
        function onRawEvent(event) {
            if (event.name === "configreloaded")
                setup.running = true;
        }
    }

    // How fast it moves: "speed" on the plugin's own line in shell.json, or
    //   omarchy-shell smooth-fullscreen speed calm
    property var shell: null
    property var manifest: null
    readonly property string plugin: manifest?.id ?? "io.github.beyonddreadful.smooth-fullscreen"
    property var settings: ({})
    readonly property var speeds: ["calm", "normal", "fast"]
    readonly property string speed: speeds.includes(settings.speed) ? settings.speed : "normal"

    FileView {
        id: config
        path: Quickshell.env("HOME") + "/.config/omarchy/shell.json"
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: root.read()
    }
    onPluginChanged: read()
    function read() {
        try {
            const mine = JSON.parse(config.text()).plugins.find(one => one?.id === plugin);
            settings = mine ?? {};
        } catch (e) {} // half written: it comes again
    }

    IpcHandler {
        target: "smooth-fullscreen"
        function speed(how: string): string {
            if (!root.speeds.includes(how))
                return "It is " + root.speed + ". It can be " + root.speeds.join(", ") + ".";
            const next = Object.assign({}, root.settings, { speed: how });
            delete next.id;
            root.shell?.updateEntryInline(root.plugin, next);
            root.settings = next;
            return "Speed: " + how;
        }
    }

    // One connection for each browser: see host.py.
    property var browsers: []

    SocketServer {
        active: true
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/smooth-fullscreen.sock"
        handler: Socket {
            id: browser
            property int pid: 0 // of the browser at the other end
            property string rest: ""
            // Everything is small and plain ASCII (see host.py). Pieces as they come: a parser
            // that waits for the end of a line would keep all of one that has none.
            parser: SplitParser {
                splitMarker: ""
                onRead: data => {
                    if (!browser.connected)
                        return;
                    const lines = (browser.rest + data).split("\n");
                    browser.rest = lines.pop();
                    if (browser.rest.length > root.longest || lines.some(line => line.length > root.longest)) {
                        browser.rest = "";
                        browser.connected = false;
                        return;
                    }
                    for (const line of lines)
                        root.hear(browser, line);
                }
            }
            onConnectedChanged: root.count(browser, connected)
            Component.onCompleted: root.count(browser, connected)
            Component.onDestruction: root.count(browser, false)
        }
    }

    readonly property int longest: 2048
    readonly property int most: 8 // browsers at a time

    function hear(browser, line) {
        let message;
        try {
            message = JSON.parse(line);
        } catch (e) {
            return;
        }
        if (typeof message !== "object" || message === null)
            return;
        if (!browser.pid)
            browser.pid = Number.isInteger(message.browser) ? message.browser : -1;
        else
            movement.item?.hear(message, browser);
    }

    function count(browser, connected) {
        const others = browsers.filter(one => one !== browser);
        if (connected && others.length >= most) {
            browser.connected = false;
            return;
        }
        browsers = connected ? [...others, browser] : others;
        if (!connected && movement.item?.client === browser)
            movement.item.client = null;
        load();
    }

    // A movement under way finishes first: taking its window down in the middle crashes the shell.
    function load() {
        movement.active = browsers.length > 0 || (movement.item?.mapped ?? false);
    }

    Loader {
        id: movement
        active: false
        source: "Movement.qml"
        onLoaded: item.speed = Qt.binding(() => root.speed)
    }
    Connections {
        target: movement.item
        function onMappedChanged() {
            Qt.callLater(root.load);
        }
    }
}
