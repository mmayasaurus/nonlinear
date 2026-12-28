// Apple's models as a small program: lines of JSON in ({"id","text","model":"Latn"|"Jpan"|"sentence"}), lines out.
//   embed run           for each text: id, tokens, whether it was cut, and three rows of numbers
import Foundation
import NaturalLanguage

func model(_ script: String) -> NLContextualEmbedding { NLContextualEmbedding(script: NLScript(rawValue: script))! }
func say(_ text: String) { FileHandle.standardError.write((text + "\n").data(using: .utf8)!) }
func now() -> Double { ProcessInfo.processInfo.systemUptime }
var models: [String: NLContextualEmbedding] = [:]
var sentence: NLEmbedding?
struct Line: Decodable { let id: String, text: String, model: String }
let started = now()
var count = 0, tokens = 0

func numbers(_ line: Line) throws -> (Int, Bool, [[Float]]) {
  if line.model == "sentence" {
    if sentence == nil { sentence = NLEmbedding.sentenceEmbedding(for: .english) }
    return (0, false, [(sentence?.vector(for: line.text) ?? []).map(Float.init)])
  }
  if models[line.model] == nil {
    let m = model(line.model), began = now()
    try m.load()
    say(String(format: "%@ loaded in %.3f s", line.model, now() - began))
    models[line.model] = m
  }
  let m = models[line.model]!
  let result = try m.embeddingResult(for: line.text, language: nil)
  let size = m.dimension, length = result.sequenceLength
  var all = [Float](repeating: 0, count: size), inner = all, most = [Float](repeating: -.infinity, count: size)
  var at = 0, inside = 0, end = line.text.startIndex
  result.enumerateTokenVectors(in: line.text.startIndex..<line.text.endIndex) { vector, range in
    let isEnd = range.isEmpty || at == 0
    for i in 0..<size {
      let v = Float(vector[i])
      all[i] += v
      if !isEnd { inner[i] += v; most[i] = max(most[i], v) }
    }
    if !isEnd { inside += 1 }
    at += 1
    end = max(end, range.upperBound)
    return true
  }
  if inside == 0 { inner = all; most = all; inside = max(at, 1) }
  return (length, length >= m.maximumSequenceLength, [all.map { $0 / Float(max(at, 1)) }, inner.map { $0 / Float(inside) }, most])
}

while let text = readLine() {
  try autoreleasepool {
    let line = try JSONDecoder().decode(Line.self, from: text.data(using: .utf8)!)
    let (length, cut, rows) = try numbers(line)
    print(line.id, length, cut ? 1 : 0, rows.map { $0.withUnsafeBytes { Data($0).base64EncodedString() } }.joined(separator: " "))
    count += 1
    tokens += length
  }
}
say(String(format: "%d texts, %d tokens, %.2f s with loading", count, tokens, now() - started))
