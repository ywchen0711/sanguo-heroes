// AI 口白的語言模型在這個背景執行緒裡跑，說話時遊戲畫面不會卡住 (llm.js 建立)
import { WebWorkerMLCEngineHandler } from 'https://esm.run/@mlc-ai/web-llm@0.2.89';
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
