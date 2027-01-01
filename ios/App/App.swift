import UIKit
import WebKit
import AVFoundation

// A native shell around the web app: updates to the site arrive by themselves, and the site's
// service worker opens it without internet after the first launch.
let home = URL(string: "https://officialhamzasajid-svg.github.io/quran-app/")!

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Heard with the silent switch on and with the screen locked.
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: scene)
        window?.rootViewController = WebController()
        window?.makeKeyAndVisible()
    }
}

final class WebController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView!
    private let retry = UIButton(type: .system)
    private let tap = UIImpactFeedbackGenerator(style: .medium)

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        c.limitsNavigationsToAppBoundDomains = true      // needed for the service worker
        c.userContentController.add(self, name: "tap")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.allowsLinkPreview = false
        // The page's bottom strip is white; carry it on under the home indicator.
        let strip = UIView()
        strip.backgroundColor = .white
        retry.setTitle("Internet nahi mila. Dobara koshish karein", for: .normal)
        retry.titleLabel?.font = .boldSystemFont(ofSize: 24)
        retry.titleLabel?.numberOfLines = 0
        retry.titleLabel?.textAlignment = .center
        retry.setTitleColor(.black, for: .normal)
        retry.backgroundColor = .white
        retry.layer.cornerRadius = 20
        retry.isHidden = true
        retry.addAction(UIAction { [weak self] _ in self?.load() }, for: .touchUpInside)
        for v in [strip, web!, retry] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            strip.leadingAnchor.constraint(equalTo: view.leadingAnchor), strip.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            strip.topAnchor.constraint(equalTo: safe.bottomAnchor), strip.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: safe.topAnchor), web.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            retry.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 24), retry.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -24),
            retry.centerYAnchor.constraint(equalTo: safe.centerYAnchor), retry.heightAnchor.constraint(equalToConstant: 160),
        ])
        load()
    }

    private func load() { retry.isHidden = true; web.isHidden = false; web.load(URLRequest(url: home)) }
    private func failed(_ error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        web.isHidden = true; retry.isHidden = false
        UIAccessibility.post(notification: .screenChanged, argument: retry)
    }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) { tap.impactOccurred(); tap.prepare() }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { failed(e) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { failed(e) }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == home.host && type == .microphone ? .grant : .deny)   // iOS itself still asks once
    }
}
