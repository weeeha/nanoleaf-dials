// Reads and sets the brightness of every display macOS can dim itself
// (built-in panels, Apple Studio/Pro Display, LG UltraFine), through the
// private DisplayServices framework that the brightness keys use.
//
//   displays get          -> [{"id":1,"main":true,"brightness":88}, ...]
//   displays set <0-100>       -> sets every such display, then prints `get`
//   displays set <0-100> <id>  -> sets that one display only
//   displays lock              -> lock the screen now (same as Apple menu > Lock Screen)
//   displays power             -> sleep all displays, or wake them if the main one is asleep;
//                                 prints {"asleep":true|false} for the state it asked for
import CoreGraphics
import Foundation
import IOKit.pwr_mgt

typealias GetFn = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
typealias SetFn = @convention(c) (CGDirectDisplayID, Float) -> Int32

guard let h = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_NOW),
      let g = dlsym(h, "DisplayServicesGetBrightness"),
      let s = dlsym(h, "DisplayServicesSetBrightness") else {
  FileHandle.standardError.write("DisplayServices not available\n".data(using: .utf8)!)
  exit(2)
}
let getB = unsafeBitCast(g, to: GetFn.self)
let setB = unsafeBitCast(s, to: SetFn.self)

func dimmable() -> [(CGDirectDisplayID, Float)] {
  var ids = [CGDirectDisplayID](repeating: 0, count: 16)
  var n: UInt32 = 0
  CGGetOnlineDisplayList(16, &ids, &n)
  var out: [(CGDirectDisplayID, Float)] = []
  for id in ids.prefix(Int(n)) {
    var b: Float = -1
    if getB(id, &b) == 0 && b >= 0 { out.append((id, b)) }
  }
  return out
}

func printAll() {
  let main = CGMainDisplayID()
  let items = dimmable().map { "{\"id\":\($0.0),\"main\":\($0.0 == main),\"brightness\":\(Int(($0.1 * 100).rounded()))}" }
  print("[" + items.joined(separator: ",") + "]")
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "get":
  printAll()
case "set":
  guard args.count > 2, let pct = Float(args[2]) else { print("usage: displays set <0-100>"); exit(64) }
  let level = max(0, min(100, pct)) / 100
  var failed = 0
  let only = args.count > 3 ? UInt32(args[3]) : nil
  for (id, _) in dimmable() where (only == nil || only == id) && setB(id, level) != 0 { failed += 1 }
  printAll()
  exit(failed == 0 ? 0 : 1)
case "lock":
  typealias LockFn = @convention(c) () -> Void
  guard let lh = dlopen("/System/Library/PrivateFrameworks/login.framework/Versions/Current/login", RTLD_NOW),
        let lf = dlsym(lh, "SACLockScreenImmediate") else {
    FileHandle.standardError.write("lock not available\n".data(using: .utf8)!)
    exit(2)
  }
  unsafeBitCast(lf, to: LockFn.self)()
  print("{\"locked\":true}")
case "power":
  if CGDisplayIsAsleep(CGMainDisplayID()) != 0 {
    // Same as `caffeinate -u`: tell macOS the user is here, which wakes the screens.
    var id: IOPMAssertionID = 0
    IOPMAssertionDeclareUserActivity("Stream Deck display dial" as CFString, kIOPMUserActiveLocal, &id)
    print("{\"asleep\":false}")
  } else {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/pmset")
    p.arguments = ["displaysleepnow"]
    try? p.run()
    p.waitUntilExit()
    print("{\"asleep\":true}")
    exit(p.terminationStatus)
  }
default:
  print("usage: displays get | displays set <0-100> [id] | displays power | displays lock")
  exit(64)
}
