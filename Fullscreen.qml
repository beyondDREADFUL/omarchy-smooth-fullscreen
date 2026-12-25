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

    // One connection for each browser: see host.py.
    property var browsers: []

    SocketServer {
        active: true
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/smooth-fullscreen.sock"
        handler: Socket {
            id: browser
            parser: SplitParser {
                onRead: line => {
                    let message;
                    try {
                        message = JSON.parse(line);
                    } catch (e) {
                        return;
                    }
                    if (!movement.item)
                        return;
                    movement.item.client = browser;
                    movement.item.hear(message);
                }
            }
            onConnectedChanged: root.count(browser, connected)
            Component.onCompleted: root.count(browser, connected)
            Component.onDestruction: root.count(browser, false)
        }
    }

    function count(browser, connected) {
        const others = browsers.filter(one => one !== browser);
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
    }
    Connections {
        target: movement.item
        function onMappedChanged() {
            Qt.callLater(root.load);
        }
    }
}
