import Foundation

final class BoardFile {
    private let url: URL
    private var expected: Data?
    private var canRead = false
    private var canWrite = false

    private var directory: URL { url.deletingLastPathComponent() }
    private var backupURL: URL { directory.appendingPathComponent("Board.last-known-good.json") }

    init(url: URL) {
        self.url = url
    }

    func load() -> [String: String] {
        canRead = false
        canWrite = false
        var snapshot: [String: String] = [:]
        if let backup = try? read(backupURL), isBoard(backup) {
            snapshot["backup"] = String(decoding: backup, as: UTF8.self)
        }
        do {
            expected = try read(url)
            canRead = true
            if let data = expected {
                if isBoard(data) {
                    canWrite = true
                    snapshot["status"] = "ready"
                    snapshot["text"] = String(decoding: data, as: UTF8.self)
                } else {
                    snapshot["status"] = "invalid"
                    snapshot["text"] = String(data: data, encoding: .utf8)
                }
            } else {
                canWrite = true
                snapshot["status"] = "missing"
            }
        } catch {
            snapshot["status"] = "unavailable"
        }
        return snapshot
    }

    func save(_ json: String) -> String {
        guard canWrite else { return "unavailable" }
        let data = Data(json.utf8)
        guard isBoard(data) else { return "write-failed" }
        do {
            guard try read(url) == expected else { return "conflict" }
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
            expected = data
        } catch {
            return "write-failed"
        }

        do {
            try data.write(to: backupURL, options: .atomic)
            return "ready"
        } catch {
            return "backup-failed"
        }
    }

    func restore(_ json: String) -> String {
        guard canRead else { return "unavailable" }
        let data = Data(json.utf8)
        guard isBoard(data) else { return "write-failed" }
        do {
            guard try read(url) == expected, try read(backupURL) == data else { return "conflict" }
            if let damaged = expected {
                let archive = directory.appendingPathComponent("Board.damaged-\(UUID().uuidString).json")
                try damaged.write(to: archive, options: .atomic)
            }
            try data.write(to: url, options: .atomic)
            expected = data
            canWrite = true
            return "ready"
        } catch {
            return "write-failed"
        }
    }

    private func isBoard(_ data: Data) -> Bool {
        guard String(data: data, encoding: .utf8) != nil,
              let object = try? JSONSerialization.jsonObject(with: data),
              let board = object as? [String: Any] else { return false }
        return board["tasks"] is [Any]
    }

    private func read(_ path: URL) throws -> Data? {
        do { return try Data(contentsOf: path) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { return nil }
    }
}
