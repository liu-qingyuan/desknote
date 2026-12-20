// desknote-ocr — resident macOS Vision OCR helper.
//
// Protocol (line-delimited JSON over stdio):
//   stdin  (one request per line):  {"image":"<base64 PNG/JPEG bytes>"}
//   stdout (one response per line): {"lines":[{"text":"...","box":{"x":..,"y":..,"w":..,"h":..}}]}
//                                    {"error":"decode"|"vision"|"request"}
//
// `box` is the normalized bounding box (0..1) in image coordinates with a
// top-left origin (Vision reports a bottom-left origin, so y is flipped here).
//
// The process is long-lived: it loads the Vision model once and keeps it warm
// across frames. The caller keeps a single child process alive and feeds frames
// through stdin instead of spawning per frame (first inference is ~20s cold).
//
// stdio uses raw Darwin read(2)/write(2) instead of FileHandle: Foundation's
// FileHandle buffers pipe I/O, which would stall a resident process whose peer
// keeps stdin open without closing it.

import Darwin
import Foundation
import ImageIO
import Vision

func writeLine(_ string: String) {
    let bytes = Array((string + "\n").utf8)
    bytes.withUnsafeBufferPointer { buffer in
        _ = Darwin.write(STDOUT_FILENO, buffer.baseAddress, buffer.count)
    }
}

// Chunked line reader over stdin (the base64 image line can be a few hundred KB).
// Darwin.read returns whatever is available, so a peer that writes a line and
// keeps the pipe open is still serviced promptly.
var lineBuffer = Data()
func nextLine() -> String? {
    var chunk = [UInt8](repeating: 0, count: 65536)
    while true {
        if let newline = lineBuffer.firstIndex(of: 0x0A) {
            let line = String(data: lineBuffer.prefix(upTo: newline), encoding: .utf8)
            lineBuffer.removeSubrange(...newline)
            return line
        }
        let count = chunk.withUnsafeMutableBytes { Darwin.read(STDIN_FILENO, $0.baseAddress, 65536) }
        guard count > 0 else { return nil }
        lineBuffer.append(contentsOf: chunk[0..<count])
    }
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
request.recognitionLanguages = ["en-US", "zh-Hans"]

while let line = nextLine() {
    guard
        let data = line.data(using: .utf8),
        let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        let base64 = object["image"] as? String,
        let imageData = Data(base64Encoded: base64),
        let source = CGImageSourceCreateWithData(imageData as CFData, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
        writeLine("{\"error\":\"decode\"}")
        continue
    }

    let handler = VNImageRequestHandler(cgImage: image, options: [:])
    do {
        try handler.perform([request])
    } catch {
        writeLine("{\"error\":\"vision\"}")
        continue
    }

    var lines: [[String: Any]] = []
    if let observations = request.results {
        for observation in observations {
            guard let candidate = observation.topCandidates(1).first else { continue }
            let box = observation.boundingBox
            lines.append([
                "text": candidate.string,
                "box": [
                    "x": Double(box.origin.x),
                    "y": Double(1.0 - box.origin.y - box.size.height),
                    "w": Double(box.size.width),
                    "h": Double(box.size.height),
                ],
            ])
        }
    }

    let payload: [String: Any] = ["lines": lines]
    if let encoded = try? JSONSerialization.data(withJSONObject: payload),
       let json = String(data: encoded, encoding: .utf8) {
        writeLine(json)
    } else {
        writeLine("{\"error\":\"json\"}")
    }
}
