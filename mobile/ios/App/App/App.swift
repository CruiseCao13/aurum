import SwiftUI
import LocalAuthentication

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup { PrivateWorkspace() }
    }
}

// Device authentication protects access to the app. The encrypted ledger
// retains its own password and is never unlocked by a JavaScript callback.
private struct PrivateWorkspace: View {
    @Environment(\.scenePhase) private var phase
    @State private var authenticated = false
    @State private var created = false
    @State private var challenge: LAContext?
    @State private var retry = false

    var body: some View {
        ZStack {
            if created {
                CapacitorView()
                    .ignoresSafeArea()
                    .opacity(authenticated && phase == .active ? 1 : 0)
                    .allowsHitTesting(authenticated && phase == .active)
                    .accessibilityHidden(!authenticated || phase != .active)
            }
            if !authenticated || phase != .active {
                Color(uiColor: .systemBackground).ignoresSafeArea()
                VStack(spacing: 20) {
                    Text("Aurum").font(.largeTitle.bold())
                    if retry {
                        Text("Device authentication required.").font(.subheadline)
                        Button("Unlock", action: authenticate).buttonStyle(.borderedProminent)
                    }
                }
            }
        }
        .onAppear { authenticate() }
        .onChange(of: phase) { next in
            if next == .background {
                authenticated = false
                challenge?.invalidate()
                challenge = nil
                retry = false
            } else if next == .active && !retry {
                authenticate()
            }
        }
    }

    private func authenticate() {
        guard phase == .active, !authenticated, challenge == nil else { return }
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            retry = true
            return
        }
        challenge = context
        retry = false
        context.evaluatePolicy(.deviceOwnerAuthentication,
            localizedReason: "Unlock your private Aurum workspace") { accepted, _ in
            DispatchQueue.main.async {
                guard challenge === context, phase != .background else { return }
                challenge = nil
                authenticated = accepted
                if accepted { created = true }
                retry = !accepted
            }
        }
    }
}
