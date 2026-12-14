import { useEffect, useState } from "react";

type Skin = "classic" | "cyber";
type Version = { version: string; time: string };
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

export default function App() {
  const [skin, setSkin] = useState<Skin>(loadSkin);
  const [now, setNow] = useState(new Date());
  const [ver, setVer] = useState<Version | null>(null);
  const [who, setWho] = useState<Who | null>(null);
  const [apiErr, setApiErr] = useState(false);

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

  useEffect(() => {
    Promise.all([fetch("/api/v1/version"), fetch("/api/v1/whoami")])
      .then(async ([v, w]) => {
        if (!v.ok || !w.ok) throw new Error("api");
        setVer(await v.json());
        setWho(await w.json());
      })
      .catch(() => setApiErr(true));
  }, []);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <span className="mark" />
          <span>NASH NOC</span>
          <span className="env">K3S-NASH</span>
        </div>
        <div className="right">
          <div className="skin">
            <button className={skin === "classic" ? "on" : ""} onClick={() => setSkin("classic")}>Classic</button>
            <button className={skin === "cyber" ? "on" : ""} onClick={() => setSkin("cyber")}>Cyber</button>
          </div>
          <div className="clock"><span>UTC</span>{fmt(now, "UTC")}</div>
          <div className="clock"><span>PST</span>{fmt(now, "America/Los_Angeles")}</div>
        </div>
      </header>

      <main>
        <section>
          <h2>Pipeline check</h2>
          <div className="cards">
            <div className="card">
              <div className="label">API</div>
              <div className={"value " + (apiErr ? "bad" : ver ? "good" : "")}>
                {apiErr ? "Unreachable" : ver ? "Online" : "Checking…"}
              </div>
              <div className="meta">{ver ? `version ${ver.version}` : " "}</div>
            </div>
            <div className="card">
              <div className="label">Signed in as</div>
              <div className="value">{who?.name || who?.user || "—"}</div>
              <div className="meta">via Authelia forward-auth</div>
            </div>
            <div className="card">
              <div className="label">Web</div>
              <div className="value good">Online</div>
              <div className="meta">skin: {skin}</div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
