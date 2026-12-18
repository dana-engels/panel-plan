import Foundation

final class BoardFile {
    private let url: URL
    private var expected: Data?
    private var canWrite = false

    init(url: URL) {
        self.url = url
    }

    func load() -> [String: String] {
        canWrite = false
        do {
            let data = try read()
            if let data, let text = String(data: data, encoding: .utf8) {
                expected = data
                canWrite = true
                return ["status": "ready", "text": text]
            }
            if data != nil { return ["status": "invalid"] }
            expected = nil
            canWrite = true
            return ["status": "missing"]
        } catch {
            return ["status": "unavailable"]
        }
    }

    func save(_ json: String) -> String {
        guard canWrite else { return "unavailable" }
        let data = Data(json.utf8)
        guard let object = try? JSONSerialization.jsonObject(with: data),
              let board = object as? [String: Any],
              board["tasks"] is [Any] else { return "write-failed" }
        do {
            guard try read() == expected else { return "conflict" }
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
            expected = data
            return "ready"
        } catch {
            return "write-failed"
        }
    }

    private func read() throws -> Data? {
        do { return try Data(contentsOf: url) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { return nil }
    }
}
