import { useEffect, useState } from "react";
import { usePoll } from "./api";
import Nodes, { NodeDetailPage } from "./pages/Nodes";
import Overview from "./pages/Overview";
import Pods from "./pages/Pods";
import Services from "./pages/Services";

type Skin = "classic" | "cyber";
type Who = { user: string | null; name: string | null };

function loadSkin(): Skin {
  try {
    return localStorage.getItem("nash-noc-skin") === "cyber" ? "cyber" : "classic";
  } catch {
    return "classic";
  }
}

function fmt(d: Date, timeZone: string) {
  return d.toLocaleTimeString("en-US", { timeZone, hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function useHash() {
  const [hash, setHash] = useState(window.location.hash || "#/");
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash || "#/");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

const NAV = [
  { href: "#/", label: "Overview", match: (h: string) => h === "#/" },
  { href: "#/nodes", label: "Nodes", match: (h: string) => h.startsWith("#/nodes") },
  { href: "#/services", label: "Services", match: (h: string) => h.startsWith("#/services") },
  { href: "#/pods", label: "Pods", match: (h: string) => h.startsWith("#/pods") },
];

function Page({ hash }: { hash: string }) {
  const [path, query = ""] = hash.slice(1).split("?");
  const node = path.match(/^\/nodes\/(.+)$/);
  if (node) return <NodeDetailPage name={decodeURIComponent(node[1])} />;
  if (path === "/nodes") return <Nodes />;
  if (path === "/services") return <Services />;
  if (path === "/pods") return <Pods key={query} problemsOnly={new URLSearchParams(query).get("problems") === "1"} />;
  return <Overview />;
}

export default function App() {
  const [skin, setSkin] = useState<Skin>(loadSkin);
  const [now, setNow] = useState(new Date());
  const hash = useHash();
  const who = usePoll<Who>("/api/v1/whoami", 300000).data;

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.skin = skin;
    try {
      localStorage.setItem("nash-noc-skin", skin);
    } catch {
      /* storage unavailable: skin just won't persist */
    }
  }, [skin]);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <span className="mark" />
          <span>NASH NOC</span>
          <span className="env">K3S-NASH</span>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className={n.match(hash.split("?")[0]) ? "on" : ""}>{n.label}</a>
          ))}
        </nav>
        <div className="right">
          <div className="skin">
            <button className={skin === "classic" ? "on" : ""} onClick={() => setSkin("classic")}>Classic</button>
            <button className={skin === "cyber" ? "on" : ""} onClick={() => setSkin("cyber")}>Cyber</button>
          </div>
          <div className="clock"><span>UTC</span>{fmt(now, "UTC")}</div>
          <div className="clock"><span>PST</span>{fmt(now, "America/Los_Angeles")}</div>
          {who?.user && <div className="who" title={`Signed in as ${who.user}`}>{(who.name || who.user).slice(0, 1).toUpperCase()}</div>}
        </div>
      </header>
      <main>
        <Page hash={hash} />
      </main>
    </div>
  );
}
