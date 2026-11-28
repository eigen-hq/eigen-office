import SwiftUI

// Eigen Office on the iPad: the server's pages (`OfficeWebView`), signed in as the desktop apps
// are (`Session`), with handwriting read on the device (`InkReading`).

@main
struct OfficeApp: App {
  @StateObject private var session = Session()
  /// The page's colour, behind the status bar (`OfficeWebView.painted`).
  @State private var pageColor: Color?

  var body: some Scene {
    WindowGroup {
      Group {
        if let account = session.signedIn {
          OfficeWebView(
            account: account,
            signedOut: {
              pageColor = nil
              Task { await session.signedOut() }
            },
            painted: { pageColor = $0 }
          )
          .id(account.token)
          .ignoresSafeArea(.container, edges: .bottom)
          // The status bar's room in the page's colour – before the page tells it, the canvas.
          .background { (pageColor ?? canvas).ignoresSafeArea() }
        } else {
          StartView(session: session)
            #if DEBUG
              .onAppear { print("OFFICE_START") }
              .task {
                await Probe.cookieProbe()
                guard let server = Probe.signInTo else { return }
                session.serverText = server
                await session.signIn()
                await Probe.waitForCallback(session)
              }
            #endif
        }
      }
      .onOpenURL { link in
        Task {
          do { try await session.take(link) } catch { session.message = error.localizedDescription }
        }
      }
    }
  }
}

/// `--color-canvas` of the web app's dark and light theme (`apps/web/src/styles/index.css`).
let canvas = Color(
  uiColor: UIColor {
    $0.userInterfaceStyle == .dark
      ? .black : UIColor(red: 0xf4 / 255, green: 0xf4 / 255, blue: 0xf5 / 255, alpha: 1)
  })

/// Before signing in – as the desktop apps' start (`desktop/cloud/start.html`): the web login's
/// dot grid, „Anmelden“ at the server shown small under it (the one signed in to last, else
/// `hostedServer`), „Server ändern“ opens its field and „Abbrechen“ goes back.
struct StartView: View {
  @ObservedObject var session: Session
  @Environment(\.colorScheme) private var scheme
  @State private var choosing = false
  /// The server before „Server ändern“ – back to it on „Abbrechen“.
  @State private var before = ""
  @FocusState private var typing: Bool

  // The web app's tokens (`apps/web/src/styles/index.css`), dark and light.
  private var dark: Bool { scheme == .dark }
  private func ink(_ dim: Double, _ light: Double) -> Color {
    dark ? .white.opacity(dim) : .black.opacity(light)
  }

  var body: some View {
    // Short (an iPhone on its side, the keyboard up): it scrolls rather than cut off the form.
    GeometryReader { room in
      ScrollView {
        column
          .frame(maxWidth: .infinity, minHeight: room.size.height)
      }
      .scrollBounceBehavior(.basedOnSize)
    }
    .background { DotGrid(dot: ink(0.14, 0.12)).background(canvas).ignoresSafeArea() }
    #if DEBUG
      .onAppear { if Probe.changeServer { choose(true) } }
    #endif
  }

  private var column: some View {
    VStack(spacing: 24) {
      // Narrow (an iPhone, Slide Over, ⅓ Split View): the title row shrinks as one.
      ViewThatFits(in: .horizontal) {
        title(1)
        title(0.75)
        title(0.55)
      }
      Text("Deine Präsentationen, Dateien und Seiten als App. Melde dich bei deinem Konto an.")
        .font(.system(size: 14))
        .lineSpacing(3)
        .multilineTextAlignment(.center)
        .foregroundStyle(ink(0.5, 0.46))
        .frame(maxWidth: 360)
      VStack(spacing: 12) {
        if choosing { field }
        Button(action: go) {
          Text("Anmelden").font(.system(size: 14, weight: .medium))
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(PrimaryButton(dark: dark))
        .disabled(session.busy)
        HStack(spacing: 6) {
          if choosing {
            link("Abbrechen") { choose(false) }
          } else {
            Text(shown(session.serverText)).foregroundStyle(ink(0.5, 0.46))
            Text("|").foregroundStyle(ink(0.5, 0.46)).accessibilityHidden(true)
            link("Server ändern") { choose(true) }
          }
        }
        .font(.system(size: 13))
      }
      .frame(maxWidth: 320)
      Text(session.message)
        .font(.system(size: 14))
        .multilineTextAlignment(.center)
        .foregroundStyle(ink(0.9, 0.88))
        .frame(maxWidth: 320, alignment: .top)
        .frame(minHeight: 20)
    }
    // A little above the middle, as the web app's login.
    .padding(.bottom, 96)
    .padding(24)
  }

  /// Cloud's mark and „Eigen Office“, at `scale` of their size.
  private func title(_ scale: CGFloat) -> some View {
    HStack(spacing: 14 * scale) {
      Image("CloudMark").resizable().scaledToFit().frame(width: 62 * scale, height: 55 * scale)
      Text("Eigen Office").font(.system(size: 44 * scale, weight: .semibold)).tracking(-0.88 * scale)
        .foregroundStyle(ink(0.9, 0.88))
        .fixedSize()
    }
  }

  private var field: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text("Adresse des Eigen-Office-Servers")
        .font(.system(size: 12, weight: .medium))
        .foregroundStyle(ink(0.5, 0.46))
      TextField("office.firma.de", text: $session.serverText)
        .font(.system(size: 14))
        .foregroundStyle(ink(0.9, 0.88))
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .keyboardType(.URL)
        .submitLabel(.go)
        .focused($typing)
        .onSubmit(go)
        .padding(.horizontal, 12)
        .frame(height: 40)
        .background(RoundedRectangle(cornerRadius: 12).fill(ink(0.06, 0.04)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(ink(0.12, 0.12)))
        .onAppear { typing = true }
    }
  }

  private func link(_ title: String, action: @escaping () -> Void) -> some View {
    Button(action: action) { Text(title).fontWeight(.medium) }
      .buttonStyle(.plain)
      .foregroundStyle(ink(0.7, 0.62))
  }

  private func go() { Task { await session.signIn() } }

  private func choose(_ open: Bool) {
    if open { before = session.serverText } else { session.serverText = before }
    session.message = ""
    withAnimation(.easeOut(duration: 0.15)) { choosing = open }
  }

  /// The server as it is shown small: its host, the whole origin when it is not https.
  private func shown(_ server: String) -> String {
    guard let url = URL(string: server), let host = url.host else { return server }
    return url.scheme == "https" ? host + (url.port.map { ":\($0)" } ?? "") : server
  }
}

/// The web login's primary button: 44 high, 12 round, a soft glow (`shadow-glow`).
struct PrimaryButton: ButtonStyle {
  let dark: Bool
  @Environment(\.isEnabled) private var enabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .foregroundStyle(dark ? Color.black : .white)
      .background(
        RoundedRectangle(cornerRadius: 12)
          .fill(dark ? Color.white.opacity(configuration.isPressed ? 1 : 0.9) : .black.opacity(configuration.isPressed ? 1 : 0.88))
      )
      .shadow(color: dark ? .white.opacity(0.14) : .black.opacity(0.12), radius: dark ? 10 : 6, y: dark ? 0 : 2)
      .opacity(enabled ? 1 : 0.5)
  }
}

/// The web app's `dot-grid`: a 1 pt dot in the middle of every 22 pt square.
struct DotGrid: View {
  let dot: Color

  var body: some View {
    Canvas { context, size in
      var dots = Path()
      for x in stride(from: 11.0, to: size.width, by: 22) {
        for y in stride(from: 11.0, to: size.height, by: 22) {
          dots.addEllipse(in: CGRect(x: x - 1, y: y - 1, width: 2, height: 2))
        }
      }
      context.fill(dots, with: .color(dot))
    }
  }
}
