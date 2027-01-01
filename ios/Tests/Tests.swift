import XCTest

final class Tests: XCTestCase {
    let app = XCUIApplication()
    func shot(_ n: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = n; a.lifetime = .keepAlways; add(a) }
    func button(_ t: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", t)).firstMatch }
    func heading() -> String { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Surah ' AND label CONTAINS 'ayat'")).firstMatch.label }

    func testListening() {
        app.launch()
        XCTAssert(button("Agli ayat").waitForExistence(timeout: 60)); sleep(3); shot("1 home")
        print("RESULT start:", heading())
        button("Play").tap()
        XCTAssert(button("Pause").waitForExistence(timeout: 20)); print("RESULT playing:", heading()); shot("2 playing")
        button("Agli ayat").tap(); sleep(2); print("RESULT after next:", heading())
        button("Agli ayat").press(forDuration: 2); sleep(1); print("RESULT after hold:", heading()); shot("3 hold")
        if button("Pause").exists { button("Pause").tap() }
        button("Qari").tap()
        XCTAssert(button("Offline mic tayyar").waitForExistence(timeout: 150)); print("RESULT offline mic ready"); shot("4 qari")
    }

    func testMicrophone() {
        app.launch()
        XCTAssert(button("Agli ayat").waitForExistence(timeout: 60)); sleep(3)
        print("RESULT buttons:", app.buttons.allElementsBoundByIndex.map(\.label))
        button("Mic").tap()
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for _ in 0..<3 {
            for t in ["Allow", "OK"] where board.buttons[t].waitForExistence(timeout: 4) {
                print("RESULT asked:", board.alerts.firstMatch.label); board.buttons[t].tap()
            }
        }
        sleep(16); shot("5 mic"); print("RESULT texts:", app.staticTexts.allElementsBoundByIndex.map(\.label))
    }

    func testOffline() {
        app.launch()
        XCTAssert(button("Agli ayat").waitForExistence(timeout: 40)); sleep(2); print("RESULT offline open:", heading())
        button("Play").tap(); sleep(3); print("RESULT offline playing:", button("Pause").exists, heading())
        button("Agli ayat").tap(); sleep(3); print("RESULT offline next:", button("Pause").exists, heading(), app.staticTexts.allElementsBoundByIndex.map(\.label))
    }
}
