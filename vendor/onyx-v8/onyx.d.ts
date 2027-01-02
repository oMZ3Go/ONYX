export type Clip = 'Idle'|'HoodieChange'|'Waiting'|'Answering'|'Thinking'|'HoodUp'|'HoodDown'|'Wave'|'Present'|'Cheer'
export type ChatState = 'idle'|'open'|'listening'|'waiting'|'thinking'|'answering'|'present'|'success'
export type Framing = 'full'|'portrait'|'guide'
export type Artwork = string | SVGSVGElement
export interface Design { front?: Artwork; back?: Artwork }
export interface MotionState { name: Clip; raised: boolean; paused: boolean }
export interface Options extends Design {
  lite?: boolean
  lazy?: boolean
  interactive?: boolean
  logo?: boolean
  paused?: boolean
  label?: string
  framing?: Framing
  poster?: boolean | string
  baseURL?: string | URL
  modelURL?: string | URL
  size?: 512 | 1024 | 2048 | 4096
  observe?: boolean
  delay?: number
  pixelRatio?: number
  fps?: number
  signal?: AbortSignal
  onState?: (state:MotionState)=>void
  onError?: (error:unknown)=>void
}
export interface PlayOptions {
  once?: boolean
  fade?: number
  returnTo?: Exclude<Clip,'HoodUp'|'HoodDown'>
  onSwap?: ()=>void
}
interface ChatControls {
  setState(state:ChatState): void
  /** Pass null to return control to the baked expression. */
  setSpeechLevel(level: number | null): void
  /** Use signed values in [-1,1]. Pass null to release. */
  setGaze(x:number|null,y?:number): void
  dispose(): void
}
interface Controls extends ChatControls {
  play(clip:Clip, options?:PlayOptions): void
  setHood(raised:boolean): void
  setVisible(showGarment:boolean): void
  setPaused(paused:boolean): void
  setFraming(kind:Framing): void
  setAngle(degrees:number): void
  update(design?:Design): Promise<void>
  changeHoodie(design:Design): Promise<void>
  render(): void
}
export interface LiveViewer extends Controls {
  mode: 'mobile'|'desktop'
  motion: Readonly<MotionState> & {
    readonly progress:number
    readonly duration:number
    seek(fraction:number):void
    reset():void
  }
  design: {canvas:HTMLCanvasElement}
  model: unknown
  renderer: unknown
}
export interface PosterViewer extends Controls {
  mode: 'poster'
  motion?: undefined
  design?: undefined
}
export type Viewer = LiveViewer | PosterViewer
export interface Chat extends ChatControls {
  open():Promise<Viewer|null>
  close():void
  readonly view:Viewer|null
}
export declare function mountOnyx(host:HTMLElement,options?:Options):Promise<Viewer>
export declare function createOnyxChat(host:HTMLElement,options?:Options):Chat
