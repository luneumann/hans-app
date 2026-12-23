// Liest QR-Codes aus einem Bild mit Apples Vision-Framework und gibt den Inhalt aus.
//   swift docs/uebergabe/qr-pruefen.swift bild.png
import Foundation
import Vision

let pfad = CommandLine.arguments[1]
let anfrage = VNDetectBarcodesRequest()
anfrage.symbologies = [.qr]
try VNImageRequestHandler(url: URL(fileURLWithPath: pfad)).perform([anfrage])
for treffer in anfrage.results ?? [] {
    if let text = treffer.payloadStringValue { print(text) }
}
