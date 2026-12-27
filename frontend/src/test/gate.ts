export interface Gate {
  /** open() を呼ぶまで終わらない */
  wait: Promise<void>
  open: () => void
}

/** 返事を止めておく門。open() を呼ぶと、待っている返事を全部返す（通信が遅いときを試す） */
export function makeGate(): Gate {
  let open: () => void = () => undefined
  const wait = new Promise<void>((resolve) => {
    open = resolve
  })
  return { wait, open: () => open() }
}
