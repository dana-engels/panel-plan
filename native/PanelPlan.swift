import AppKit
import UniformTypeIdentifiers
import WebKit

@MainActor
final class PanelPlanApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private let popover = NSPopover()
    private let popoverHost = NSView()
    private var item: NSStatusItem?
    private var webView: WKWebView?
    private var boardWindow: NSWindow?
    private let fileManager = FileManager.default

    private var boardURL: URL {
        fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("PanelPlan", isDirectory: true)
            .appendingPathComponent("Board.json")
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Board") else {
            displayError("Panel Plan could not find its board.")
            NSApp.terminate(nil)
            return
        }

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.add(self, name: "panelPlan")
        if let data = try? Data(contentsOf: boardURL),
           let object = try? JSONSerialization.jsonObject(with: data),
           let json = try? JSONSerialization.data(withJSONObject: object),
           let source = String(data: json, encoding: .utf8) {
            configuration.userContentController.addUserScript(
                WKUserScript(source: "window.panelPlanInitialState = " + source + ";",
                             injectionTime: .atDocumentStart, forMainFrameOnly: true)
            )
        }

        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        webView = web
        let controller = NSViewController()
        controller.view = popoverHost
        mountBoard(in: popoverHost)
        popover.contentViewController = controller
        popover.behavior = .transient
        popover.contentSize = NSSize(width: 980, height: 690)
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())

        let status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        status.button?.image = NSImage(systemSymbolName: "checkmark.square", accessibilityDescription: "Panel Plan")
        status.button?.toolTip = "Panel Plan"
        status.button?.setAccessibilityLabel("Panel Plan")
        status.button?.target = self
        status.button?.action = #selector(toggleBoard)
        item = status
        DispatchQueue.main.async { self.showBoard() }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showBoard()
        return true
    }

    @objc private func toggleBoard() {
        if popover.isShown { popover.performClose(nil) }
        else { showBoard() }
    }

    private func showBoard() {
        if let window = boardWindow, window.isVisible || window.isMiniaturized {
            showBoardWindow(window)
            return
        }

        guard !popover.isShown, let button = item?.button else { return }
        if let area = button.window?.screen?.visibleFrame {
            popover.contentSize = NSSize(width: min(980, area.width - 28), height: min(690, area.height - 44))
        }
        NSApp.activate()
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        popover.contentViewController?.view.window?.makeKey()
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('focus'))")
    }

    private func mountBoard(in host: NSView) {
        guard let web = webView, web.superview !== host else { return }
        web.removeFromSuperview()
        web.frame = host.bounds
        web.autoresizingMask = [.width, .height]
        host.addSubview(web)
    }

    private func toggleWindow() {
        if let window = boardWindow, window.isVisible {
            window.close()
            showBoard()
            return
        }

        let window = boardWindow ?? makeBoardWindow()
        guard let host = window.contentView else { return }
        popover.animates = false
        popover.close()
        popover.animates = true
        mountBoard(in: host)
        webView?.evaluateJavaScript("window.panelPlanSetWindowed(true)")
        showBoardWindow(window)
    }

    private func makeBoardWindow() -> NSWindow {
        let screen = item?.button?.window?.screen?.visibleFrame ?? NSScreen.main?.visibleFrame
        let width = min(1140, (screen?.width ?? 1180) - 40)
        let height = min(780, (screen?.height ?? 820) - 40)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: false)
        window.title = "Panel Plan"
        window.contentMinSize = NSSize(width: 420, height: 320)
        window.isReleasedWhenClosed = false
        window.delegate = self
        if !window.setFrameUsingName("PanelPlanBoard") { window.center() }
        window.setFrameAutosaveName("PanelPlanBoard")
        boardWindow = window
        return window
    }

    private func showBoardWindow(_ window: NSWindow) {
        NSApp.activate()
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('focus'))")
    }

    func windowWillClose(_ notification: Notification) {
        guard let window = notification.object as? NSWindow, window === boardWindow else { return }
        mountBoard(in: popoverHost)
        webView?.evaluateJavaScript("window.panelPlanSetWindowed(false)")
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Board")
        decisionHandler(navigationAction.request.url?.standardizedFileURL == page?.standardizedFileURL ? .allow : .cancel)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let payload = message.body as? [String: Any],
              let action = payload["action"] as? String else { return }

        switch action {
        case "save":
            guard let json = payload["json"] as? String else { return }
            do {
                try fileManager.createDirectory(at: boardURL.deletingLastPathComponent(), withIntermediateDirectories: true)
                try Data(json.utf8).write(to: boardURL, options: .atomic)
            } catch {
                webView?.evaluateJavaScript("window.panelPlanSaveError()")
            }
        case "export":
            if let json = payload["json"] as? String { exportBackup(json) }
        case "import":
            importBackup()
        case "toggle-window":
            toggleWindow()
        case "quit":
            NSApp.terminate(nil)
        default:
            break
        }
    }

    private func exportBackup(_ json: String) {
        let panel = NSSavePanel()
        panel.title = "Export Panel Plan"
        panel.allowedContentTypes = [.json]
        panel.nameFieldStringValue = "Panel-Plan-backup.json"
        panel.canCreateDirectories = true
        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            do { try Data(json.utf8).write(to: url, options: .atomic) }
            catch { self.displayError("The backup could not be saved.") }
            self.showBoard()
        }
    }

    private func importBackup() {
        let panel = NSOpenPanel()
        panel.title = "Import Panel Plan Backup"
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            do {
                let values = try url.resourceValues(forKeys: [.fileSizeKey])
                guard (values.fileSize ?? Int.max) <= 10_000_000 else {
                    self.displayError("This backup is too large to import.")
                    return
                }
                let text = try String(contentsOf: url, encoding: .utf8)
                self.webView?.callAsyncJavaScript("window.panelPlanImport(text)", arguments: ["text": text],
                                                   in: nil, in: .page)
                self.showBoard()
            } catch {
                self.displayError("The backup could not be opened.")
            }
        }
    }

    private func displayError(_ message: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
    }
}

@main
struct PanelPlanMain {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        let delegate = PanelPlanApp()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) { app.run() }
    }
}
