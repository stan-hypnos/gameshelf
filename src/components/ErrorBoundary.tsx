import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/**
 * 兜底：任何一处渲染异常都不该让窗口变成纯黑空白。
 * 没有它会话里只要有一条脏数据（缺字段、手改过的备份），用户就只能杀进程。
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[GameShelf] 界面渲染出错', error, info.componentStack)
  }

  private reload = () => {
    window.location.reload()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0c] px-6">
        <div className="w-full max-w-[560px] rounded-2xl border border-[#5a2a2a] bg-[#1b1214]/80 p-7">
          <h1 className="text-[19px] font-semibold text-[#f0d8d4]">界面遇到一个错误</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-[#c9a9a4]">
            游戏数据还在本地数据库里，没有丢。可以先重新加载；如果反复出现，去「数据管理」导出一份 JSON
            备份后告诉我具体操作步骤。
          </p>
          <pre className="mt-4 max-h-[160px] overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-black/40 px-3.5 py-3 text-[11.5px] leading-relaxed text-[#e8aaa4]">
            {String(error?.message || error)}
          </pre>
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={this.reload}
              className="h-9 rounded-full bg-gold px-5 text-[12.5px] font-semibold text-[#15130c] transition-opacity hover:opacity-90"
            >
              重新加载
            </button>
            <span className="text-[11.5px] text-white/35">数据不会因为重新加载而丢失</span>
          </div>
        </div>
      </div>
    )
  }
}
