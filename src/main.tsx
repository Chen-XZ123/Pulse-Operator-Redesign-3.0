import React, {
  Component,
  type ReactNode,
  useEffect,
  useState,
  lazy,
  Suspense,
} from "react";
import { createRoot } from "react-dom/client";
import {
  installDemoRuntime,
  readState,
  saveState,
  resetDemo,
} from "./demo/runtime";
import { sourceCommit } from "./demo/baseline";
import { ids, type Scene, type Phase } from "./demo/fixtures";
import { LanguageProvider } from "../platform/apps/web/app/_components/i18n";
const OperatorPage = lazy(
  () => import("../platform/apps/web/app/operator/page"),
);
const StudentPage = lazy(() => import("../platform/apps/web/app/student/page"));
const DisplayPage = lazy(() => import("../platform/apps/web/app/display/page"));
const ModeratorPage = lazy(
  () => import("../platform/apps/web/app/moderator/page"),
);
const HelpPage = lazy(() => import("../platform/apps/web/app/help/page"));
const StudentHistoryPage = lazy(
  () => import("../platform/apps/web/app/student/history/page"),
);
import "../platform/apps/web/app/globals.css";
import "./studio.css";
import "./design-standard.css";
const ClassroomHistoryPage = lazy(() =>
  import("../platform/apps/web/app/student/classroom-history-page").then(
    (m) => ({ default: m.ClassroomHistoryPage }),
  ),
);
installDemoRuntime();
class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: string }
> {
  state = { error: "" };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error ? (
      <main className="studio-error">
        <h1>这个演示页面暂时无法显示</h1>
        <p>可以重置演示后重试。</p>
        <button
          onClick={() => {
            resetDemo();
            location.assign("/operator");
          }}
        >
          重置演示
        </button>
        <details>
          <summary>查看问题</summary>
          <pre>{this.state.error}</pre>
        </details>
      </main>
    ) : (
      this.props.children
    );
  }
}
function Studio() {
  const query = new URLSearchParams(location.search);
  const [notice, setNotice] = useState("");
  const [state, setState] = useState(readState);
  const role = location.pathname.startsWith("/display")
    ? "display"
    : location.pathname.startsWith("/student")
      ? "student"
      : location.pathname.startsWith("/moderator")
        ? "moderator"
        : location.pathname.startsWith("/help")
          ? "help"
          : "operator";
  useEffect(() => {
    const show = (e: Event) => setNotice((e as CustomEvent<string>).detail);
    const update = () => setState(readState());
    window.addEventListener("pulse-demo-notice", show);
    window.addEventListener("pulse-demo-state", update);
    window.addEventListener("pulse-selection", update);
    window.addEventListener("pulse-peer-update", update);
    return () => {
      window.removeEventListener("pulse-demo-notice", show);
      window.removeEventListener("pulse-demo-state", update);
      window.removeEventListener("pulse-selection", update);
      window.removeEventListener("pulse-peer-update", update);
    };
  }, []);
  const changeScene = (scene: Scene) => {
    query.set("scene", scene);
    location.assign(`${location.pathname}?${query}`);
  };
  const historyMatch = location.pathname.match(
    /^\/student\/classrooms\/([^/]+)\/([^/]+)$/,
  );
  let page: ReactNode = historyMatch ? (
    <ClassroomHistoryPage
      courseId={historyMatch[1]!}
      classSessionId={historyMatch[2]!}
      initialQuery={query.get("history_query") || ""}
      syntheticSignInEnabled={true}
    />
  ) : role === "operator" ? (
    <OperatorPage />
  ) : role === "student" ? (
    location.pathname.includes("/history") ? (
      <StudentHistoryPage />
    ) : (
      <StudentPage />
    )
  ) : role === "display" ? (
    <DisplayPage />
  ) : role === "moderator" ? (
    <ModeratorPage />
  ) : (
    <HelpPage />
  );
  return (
    <>
      <header className="studio-bar">
        <a className="studio-title" href="/operator">
          PULSE <span>视觉原型</span>
        </a>
        <nav aria-label="演示视角">
          {[
            ["operator", "老师"],
            ["student", "学生"],
            ["display", "大屏"],
            ["moderator", "管理员"],
            ["help", "帮助"],
          ].map(([key, label]) => (
            <a
              key={key}
              aria-current={role === key ? "page" : undefined}
              href={`/${key}`}
            >
              {label}
            </a>
          ))}
        </nav>
        <details className="studio-tools">
          <summary>演示设置</summary>
          <div className="studio-settings">
            <p>仅供本地模拟，请勿输入真实学生信息或密码。</p>
            <div className="studio-field">
              <label htmlFor="demo-scene">页面状态</label>
              <select
                id="demo-scene"
                value={query.get("scene") || "ready"}
                onChange={(e) => changeScene(e.target.value as Scene)}
              >
                <option value="ready">正常</option>
                <option value="empty">空白数据</option>
                <option value="loading">加载中（12 秒）</option>
                <option value="error">加载失败</option>
                <option value="signed-out">未登录</option>
              </select>
            </div>
            <div className="studio-field">
              <label htmlFor="demo-phase">课堂阶段</label>
              <select
                id="demo-phase"
                value={state.phase}
                onChange={(e) => {
                  saveState({
                    ...readState(),
                    phase: e.target.value as Phase,
                    version: state.version + 1,
                  });
                  location.reload();
                }}
              >
                <option value="draft">备课中</option>
                <option value="check_in_open">签到中</option>
                <option value="active">授课中</option>
                <option value="completed">已结束</option>
              </select>
            </div>
            <div className="studio-field">
              <label htmlFor="demo-slide">课件页面</label>
              <select
                id="demo-slide"
                value={state.slide}
                onChange={(e) => {
                  saveState({
                    ...readState(),
                    slide: Number(e.target.value),
                    version: state.version + 1,
                  });
                  location.reload();
                }}
              >
                <option value="0">1 · 从想法到原型</option>
                <option value="1">2 · 描述问题</option>
                <option value="2">3 · 可体验的版本</option>
              </select>
            </div>
            <button
              onClick={() => {
                resetDemo();
                location.assign("/operator");
              }}
            >
              重置全部演示
            </button>
            <a href={`/student?access_code=DEMO-ABCD-EFGH`}>查看学生签到入口</a>
            <small>源码基线：{sourceCommit.slice(0, 8)} · 仅本浏览器保存</small>
          </div>
        </details>
        {(query.get("scene") === "signed-out" || state.signedOut) && (
          <button
            className="studio-enter"
            onClick={() => {
              saveState({ ...state, signedOut: false });
              query.delete("scene");
              location.assign(`${location.pathname}?${query}`);
            }}
          >
            无需账号，进入演示
          </button>
        )}
        <span className="studio-synthetic">合成数据</span>
      </header>
      {notice && (
        <div className="studio-notice" role="status">
          {notice}
          <button aria-label="关闭提示" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}
      <ErrorBoundary>
        <Suspense
          fallback={
            <main className="studio-error" role="status">
              正在打开演示页面…
            </main>
          }
        >
          <LanguageProvider initialLocale="zh-CN">{page}</LanguageProvider>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
