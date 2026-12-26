"""Offline English to Chinese text translation. No microphone, media files, sockets or model downloads."""
from __future__ import annotations
import sys, os, time, json, re, pathlib
t0=time.monotonic()
ROOT=pathlib.Path(__file__).resolve().parent
os.environ.update(OMP_NUM_THREADS="3", OPENBLAS_NUM_THREADS="1",MKL_NUM_THREADS="3",TOKENIZERS_PARALLELISM="false")
def send(**values):
    sys.stdout.buffer.write((json.dumps(values,ensure_ascii=False,separators=(',',':'))+'\n').encode('utf-8'))
    sys.stdout.buffer.flush()
def ms(start):return round((time.monotonic()-start)*1000)
def init():
    import sentencepiece as spm
    import ctranslate2 as ct2
    global sp, model
    # Native model loaders on Windows may reject absolute paths with Unicode characters.
    os.chdir(ROOT)
    folder=pathlib.Path("mt")/"en_zh"
    sp=spm.SentencePieceProcessor(model_file=str(folder/"sentencepiece.model"))
    model=ct2.Translator(str(folder/"model"),device="cpu",compute_type="int8",inter_threads=1,intra_threads=3)
    return sp,model

def translate(src):
    tokens=sp.encode(src,out_type=str)[:160]
    result=model.translate_batch([tokens],beam_size=2,max_decoding_length=100,disable_unk=True,repetition_penalty=1.06)[0]
    target=''.join(result.hypotheses[0]).replace('▁',' ').strip()
    target=re.sub(r'(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff，。！])','',target)
    return target
def transport_hint(text):
    # Disambiguate an intransitive breakdown, leaving English and model prompts untouched.
    return re.sub(r'\b(train|bus|vehicle|engine|truck|van|car|motorcycle|taxi)\s+broke\s+down(?=\s+(?:on|in|at|near|before|after|during|yesterday|again|last|while|and|so)\b|[.,;!?]|$)',r'\1 malfunctioned',text,flags=re.I)

def normalized_translation(src):
    # Keep the original transcription intact. Clarify ambiguous dev terms for the small model.
    text=re.sub(r'\bpull request(s?)\b',r'merge request\1',src,flags=re.I)
    repository=bool(re.search(r'\brepos?\b|\b(?:fork|git|github|clone|pull request|source code|code)\b.{0,55}\brepositor(?:y|ies)\b',src,re.I))
    if repository:
        text=re.sub(r'\brepos?\b','code repository',text,flags=re.I)
        text=re.sub(r'\bfork(?=\s+(?:the|a|this|your|that)\s+(?:code\s+)?repositor(?:y|ies)\b)','copy',text,flags=re.I)
    target=translate(transport_hint(text))
    if repository:
        target=re.sub(r'(?:代码)?(?:寄存器|存储库|储存库|储藏库|代码库|源码库)','代码仓库',target)
    if re.search(r'\bpull requests?\b',src,re.I):
        target=target.replace('合并请求','拉取请求').replace('拉动请求','拉取请求')
    return target


def run(item):
    started=time.monotonic()
    source=item["text"].strip()[:520]
    if not source or not re.search(r"[a-zA-Z0-9]", source):
        return {"skip": True}
    tr=normalized_translation(source)
    return dict(en=source,zh=tr,lang="en",asr=0,mt=ms(started))

def main():
    try:init()
    except Exception:
        send(type="error",reason="请检查本机英译中模型及 Python 运行环境。");return
    send(type='ready',t=ms(t0))
    for line in sys.stdin.buffer:
        begin=time.monotonic()
        try:
            msg=json.loads(line)
            val=run(msg)
            send(type='line',key=msg.get('key',0),cost=ms(begin),**val)
        except Exception:send(type="error",reason="本机英译中失败，请重试。")
if __name__=='__main__':main()
