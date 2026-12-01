import { z } from "zod";
import type { Store } from "./store";

export const providers = {
 gemini:{label:"Google AI Studio / Gemini",url:"https://generativelanguage.googleapis.com/v1beta/models",wire:"gemini"},
 openai:{label:"OpenAI",url:"https://api.openai.com/v1",wire:"openai"},
 xai:{label:"Grok",url:"https://api.x.ai/v1",wire:"openai"},groq:{label:"Groq",url:"https://api.groq.com/openai/v1",wire:"openai"},
 openrouter:{label:"OpenRouter",url:"https://openrouter.ai/api/v1",wire:"openai"},anthropic:{label:"Claude",url:"https://api.anthropic.com/v1",wire:"anthropic"},
 deepseek:{label:"DeepSeek",url:"https://api.deepseek.com/v1",wire:"openai"},mistral:{label:"Mistral",url:"https://api.mistral.ai/v1",wire:"openai"},
 together:{label:"Together AI",url:"https://api.together.xyz/v1",wire:"openai"},fireworks:{label:"Fireworks AI",url:"https://api.fireworks.ai/inference/v1",wire:"openai"},
 cerebras:{label:"Cerebras",url:"https://api.cerebras.ai/v1",wire:"openai"},nvidia:{label:"NVIDIA",url:"https://integrate.api.nvidia.com/v1",wire:"openai"},
 moonshot:{label:"Moonshot / Kimi",url:"https://api.moonshot.ai/v1",wire:"openai"},qwen:{label:"Qwen",url:"https://dashscope-intl.aliyuncs.com/compatible-mode/v1",wire:"openai"},
 lmstudio:{label:"LM Studio",url:"http://127.0.0.1:1234/v1",wire:"openai"},ollama:{label:"Ollama",url:"http://127.0.0.1:11434/v1",wire:"openai"},custom:{label:"Custom OpenAI-compatible",url:"",wire:"openai"},
} as const;
export type Provider = keyof typeof providers;
const configSchema=z.object({provider:z.enum(Object.keys(providers) as [Provider,...Provider[]]),models:z.array(z.string()).min(1).max(5),baseUrl:z.string().default("")});
export type AIConfig=z.infer<typeof configSchema>;
export const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
export const redact=(text:string,key:string)=>key?text.replaceAll(key,"[secret]"):text;
export function parseJSON(text:string):unknown{
 const clean=text.trim().replace(/^```(?:json)?\s*|\s*```$/g,"");let got:unknown;
 try{got=JSON.parse(clean);}catch{let depth=0,start=-1,quoted=false,escape=false;for(let i=0;i<clean.length;i++){const c=clean[i];if(quoted){if(escape)escape=false;else if(c==="\\")escape=true;else if(c==='"')quoted=false;continue;}if(c==='"'){quoted=true;continue;}if(c==="{"||c==="["){if(depth++===0)start=i;}else if(c==="}"||c==="]"){if(--depth===0&&start>=0){try{got=JSON.parse(clean.slice(start,i+1));break;}catch{start=-1;}}}}if(got===undefined)throw new Error("AI returned no usable JSON");}
 return obj(got).items??got;
}
export function eventsJSON(text:string):Record<string,unknown>{let content="";let usage:unknown={};const calls=new Map<number,string>();for(const line of text.split("\n")){if(!line.trim().startsWith("data:"))continue;let d:Record<string,unknown>;try{d=obj(JSON.parse(line.trim().slice(5)));}catch{continue;}usage=d.usage??usage;for(const c of arr(d.choices)){const ch=obj(c);for(const p of [obj(ch.delta),obj(ch.message)]){if(typeof p.content==="string")content+=p.content;for(const t of arr(p.tool_calls)){const call=obj(t);const i=Number(call.index??0);calls.set(i,(calls.get(i)??"")+String(obj(call.function).arguments??""));}}}}return {choices:[{message:{content:content||[...calls.values()].join("")}}],usage};}
export class AIError extends Error{constructor(message:string,readonly status=0,readonly wait?:number,readonly daily=false){super(message);}}
export function retryDelay(error:unknown,attempt:number,live=false):number|null{if(!(error instanceof AIError)||attempt>=2||error.daily)return null;if(error.status===429||error.status>=500)return Math.min(error.wait??(error.status===429?[20,40][attempt]:[5,10][attempt])!,live?15:60)*1000;return null;}
export class AIClient {
 constructor(readonly store:Store,readonly fetcher:typeof fetch=fetch){}
 config():AIConfig {return configSchema.parse(this.store.get("ai",{provider:"gemini",models:["gemini-2.5-flash"],baseUrl:""}));}
 async key(provider=this.config().provider){return await Bun.secrets.get({service:"com.ardzero.cutsy.ai",name:provider})??"";}
 async public(){const c=this.config();return {...c,hasKey:Boolean(await this.key())};}
 async save(c:AIConfig,key?:string){configSchema.parse(c);if(c.baseUrl){const u=new URL(c.baseUrl);if(!["http:","https:"].includes(u.protocol)||u.username||u.password)throw new Error("Use an HTTP or HTTPS endpoint without embedded credentials");}if(c.provider==="custom"&&!c.baseUrl)throw new Error("Custom provider requires an endpoint");if(key!==undefined){if(key)await Bun.secrets.set({service:"com.ardzero.cutsy.ai",name:c.provider,value:key});else await Bun.secrets.delete({service:"com.ardzero.cutsy.ai",name:c.provider});}this.store.set("ai",c);}
 async request(path:string,body:unknown,signal?:AbortSignal,method="POST"){const c=this.config(),p=providers[c.provider],key=await this.key();const url=(c.baseUrl||p.url).replace(/\/$/,"")+path;const headers:Record<string,string>={"Content-Type":"application/json"};if(key){if(p.wire==="gemini")headers["x-goog-api-key"]=key;else if(p.wire==="anthropic")headers["x-api-key"]=key;else headers.Authorization=`Bearer ${key}`;}if(p.wire==="anthropic")headers["anthropic-version"]="2023-06-01";
 const r=await this.fetcher(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(180000)])});const text=await r.text();if(!r.ok){const delay=Number(r.headers.get("retry-after")??NaN);const m=text.match(/"retryDelay"\s*:\s*"([\d.]+)s"/);throw new AIError(redact(`HTTP ${r.status}: ${text.slice(0,700)}`,key),r.status,Number.isFinite(delay)?Math.max(0,delay):m?Number(m[1]):undefined,/PerDay|per day|daily/i.test(text));}try{return obj(JSON.parse(text));}catch{return eventsJSON(text);}}
 async models(signal?:AbortSignal):Promise<string[]>{const c=this.config();const gem=providers[c.provider].wire==="gemini";const d=await this.request(gem?"?pageSize=200":"/models",undefined,signal,"GET");return arr(gem?d.models:d.data).map(obj).filter(m=>!gem||arr(m.supportedGenerationMethods).includes("generateContent")).map(m=>String(gem?m.name:m.id).replace(/^models\//,"")).filter(m=>!/(whisper|tts|transcribe|speech|audio|realtime|image|imagen|veo-|embed|moderation|guard|rerank)/i.test(m)).sort((a,b)=>{const score=(s:string)=>/mini|haiku|nano|small|lite|8b/.test(s)?0:/flash|fast|turbo/.test(s)?1:2;return score(a)-score(b)||b.localeCompare(a);}).slice(0,400);}
 async generate<T>(prompt:string,schema:z.ZodType<T>,purpose:string,options:{signal?:AbortSignal;jobId?:string;live?:boolean;images?:{data:string;mime:string}[];audio?:{data:string;mime:string};thinking?:string}={}):Promise<T>{
 const c=this.config(),p=providers[c.provider];if(!await this.key()&&!["ollama","lmstudio","custom"].includes(c.provider))throw new Error("Add an AI key in Settings before finding clips");
 const jsonSchema=z.toJSONSchema(schema,{unrepresentable:"any"});const wrapped=prompt+"\nAnswer JSON only, as {\"items\": value}, where value follows this JSON Schema:\n"+JSON.stringify(jsonSchema);let last:unknown;
 for(const model of c.models)for(let attempt=0;attempt<3;attempt++){
 options.signal?.throwIfAborted();try{let d:Record<string,unknown>;let text="";let input=0,output=0;
 if(p.wire==="gemini"){
 const parts:unknown[]=[...(options.images??[]).map(i=>({inlineData:{mimeType:i.mime,data:i.data}})),...(options.audio?[{inlineData:{mimeType:options.audio.mime,data:options.audio.data}}]:[]),{text:prompt}];
 const gen:Record<string,unknown>={temperature:0.4,responseMimeType:"application/json",responseJsonSchema:jsonSchema};if(options.thinking)gen.thinkingConfig=/^\d+$/.test(options.thinking)?{thinkingBudget:Number(options.thinking)}:{thinkingLevel:options.thinking};
 try{d=await this.request(`/${model.replace(/^models\//,"")}:generateContent`,{contents:[{role:"user",parts}],generationConfig:gen},options.signal);}catch(e){if(e instanceof AIError&&[400,422].includes(e.status)&&!/api.key/i.test(e.message)){parts[parts.length-1]={text:wrapped};d=await this.request(`/${model}:generateContent`,{contents:[{role:"user",parts}]},options.signal);}else throw e;}
 const candidate=obj(arr(d.candidates)[0]);text=arr(obj(candidate.content).parts).map(x=>String(obj(x).text??"")).join("");const u=obj(d.usageMetadata);input=Number(u.promptTokenCount??0);output=Math.max(0,Number(u.totalTokenCount??0)-input);
 }else if(p.wire==="anthropic"){
 d=await this.request("/messages",{model,max_tokens:8192,temperature:0.4,messages:[{role:"user",content:[...(options.images??[]).map(i=>({type:"image",source:{type:"base64",media_type:i.mime,data:i.data}})),{type:"text",text:wrapped}]}]},options.signal);text=arr(d.content).filter(x=>obj(x).type==="text").map(x=>String(obj(x).text??"")).join("");const u=obj(d.usage);input=Number(u.input_tokens??0);output=Number(u.output_tokens??0);
 }else{
 const content=options.images?.length?[{type:"text",text:wrapped},...options.images.map(i=>({type:"image_url",image_url:{url:`data:${i.mime};base64,${i.data}`}}))]:wrapped;
 let response:Record<string,unknown>|undefined;for(const extra of [{temperature:0.4,response_format:{type:"json_object"}},{response_format:{type:"json_object"}},{}]){try{response=await this.request("/chat/completions",{model,messages:[{role:"user",content}],stream:false,...extra},options.signal);break;}catch(e){if(!(e instanceof AIError)||![400,422].includes(e.status))throw e;last=e;}}if(!response)throw last;d=response;const msg=obj(obj(arr(d.choices)[0]).message);text=String(msg.content||obj(obj(arr(msg.tool_calls)[0]).function).arguments||"");const u=obj(d.usage);input=Number(u.prompt_tokens??0);output=Number(u.completion_tokens??0);
 }
 this.store.usage(input,output,c.provider,model,purpose,options.jobId??null);
 return schema.parse(parseJSON(text));
 }catch(e){last=e;const wait=retryDelay(e,attempt,options.live);if(wait===null)break;await new Promise<void>((resolve,reject)=>{const timer=setTimeout(resolve,wait);options.signal?.addEventListener("abort",()=>{clearTimeout(timer);reject(options.signal?.reason)},{once:true});});}}
 throw new Error(last instanceof Error?last.message:"No AI model answered");
 }
 async test(){return this.generate('Return ["ok"].',z.array(z.string()),"Connection test");}
}
