import Foundation

@main
struct BoardFileTests {
    static func main() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let url = directory.appendingPathComponent("Board.json")
        defer { try? FileManager.default.removeItem(at: directory) }

        let first = BoardFile(url: url)
        let initial = #"{"tasks":[{"id":"test","title":"Test task"}]}"#
        let updated = #"{"tasks":[{"id":"test","title":"Edited task"}]}"#
        precondition(first.load()["status"] == "missing", "A new board starts empty")
        precondition(first.save(initial) == "ready", "A first save creates the board directory")
        let second = BoardFile(url: url)
        precondition(second.load()["text"] == initial, "A restart reads the exact saved board")
        precondition(second.save("{") == "write-failed", "Invalid writes are rejected")
        precondition(first.save(updated) == "ready", "A valid edit replaces the saved board")
        precondition(second.save(initial) == "conflict", "Another writer cannot overwrite a known newer save")
        let current = try String(contentsOf: url, encoding: .utf8)
        precondition(current == updated, "The newer save survives the conflict")

        let invalidBytes = Data([0xff, 0xfe, 0xff])
        try invalidBytes.write(to: url, options: .atomic)
        precondition(second.load()["status"] == "invalid", "An unreadable save is distinct from a new board")
        precondition(second.save(initial) == "unavailable", "An unreadable save is preserved")
        let preserved = try Data(contentsOf: url)
        precondition(preserved == invalidBytes, "The unreadable file remains byte-for-byte intact")
        print("BoardFile tests passed")
    }
}
