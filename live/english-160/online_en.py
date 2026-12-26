"""English caption preview, continuous 16 kHz speech input. No audio files, microphone or network."""
import os, sys, time, pathlib, runpy, base64, json, re
start=time.perf_counter()
HERE=pathlib.Path(__file__).resolve().parent
mt=runpy.run_path(str(HERE.parent/'offline_worker.py'))
send=mt['send']
def elapsed(t):
    return int(round(1000*(time.perf_counter()-t)))
def init():
    global np,recognizer,sp,model
    import numpy as np, sherpa_onnx
    # Use relative model names to support non-ASCII installation directories on Windows.
    os.chdir(HERE.parent)
    m=pathlib.Path("english-160")
    recognizer=sherpa_onnx.OnlineRecognizer.from_transducer(
        tokens=str(m/'tokens.txt'),encoder=str(m/'encoder.int8.onnx'),
        decoder=str(m/'decoder.onnx'),joiner=str(m/'joiner.int8.onnx'),
        num_threads=1, model_type="zipformer2", provider='cpu',
        enable_endpoint_detection=True,rule1_min_trailing_silence=2.4,
        rule2_min_trailing_silence=1.05,rule3_min_utterance_length=23,
        decoding_method='greedy_search',sample_rate=16000,feature_dim=80)
    sp,model=mt['init']()
def preview(src,final=False):
    # Same tokenizer and bilingual terminology as the full local translator. Beam 1 during speech.
    text=re.sub(r'\brepos?\b','code repository',src,flags=re.I)
    text=text.strip(" ,，.;:")
    # Incomplete function words are a frequent source of invented places, dates and titles.
    if not final:
        text=re.sub(r'(?i)(?:\s+(?:of|the|a|an|for|as|and|with|to|in|on|at|by|from|or))+$','',text)
    if text.lower() in {'the','a','an','as','of','or','to','for','by','on','in','at','from','with','but','and','it','its','so','my','our','your','their'}:return ''
    if not text:return ''
    text=re.sub(r'\bfork(?=\s+(?:the|this|your|that|a)\s+(?:code\s+)?repositor(?:y|ies))','copy',text,flags=re.I)
    text=re.sub(r'\bpull requests?\b','merge request',text,flags=re.I)
    seq=sp.encode(mt['transport_hint'](text),out_type=str)[:80]
    out=model.translate_batch([seq],beam_size=3 if final else 2,num_hypotheses=2,max_decoding_length=min(72,8+len(seq)*3),disable_unk=True,repetition_penalty=1.08,no_repeat_ngram_size=3)[0]
    zh=''
    for h in out.hypotheses:
        candidate=''.join(h).replace('▁',' ').strip()
        if not re.search(r'[\u3400-\u9fff]',candidate) or re.search(r'[\ue000-\uf8ff\u3040-\u30ff\ufffd]',candidate):continue
        if re.search(r'\d',candidate) and not re.search(r'(?i)\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|first|second|third|fourth|fifth|[a-z]+teen)\b',text):continue
        if re.search(r'(.{2,12})\1\1',candidate) or len(candidate)>9+len(src)*1.3:continue
        zh=candidate;break
    zh=re.sub(r'(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff，。！])','',zh)
    if 'repository' in text.lower():zh=re.sub(r'(?:代码)?(?:寄存器|储存库|存储库|代码库)','代码仓库',zh)
    if 'pull request' in src.lower():zh=zh.replace('合并请求','拉取请求')
    return zh
class Stream:
    def __init__(self):
        self.s=recognizer.create_stream()
        self.id=1
        self.n=0
        self.cut=0
        self.zh=False
        self.caption=''
        self.cache=''
        self.last=-16000
        self.hyp=''
        self.since=0
        self.beg=None
    def step(self,item):
        t=time.perf_counter()
        drain=item.get('op')=='drain'
        if drain:
            if not self.n:return
            # End padding lets the recognizer emit trailing words even if playback stops.
            a=np.zeros(14400,dtype=np.float32)
        else:
            raw=base64.b64decode(item['pcm'],validate=True)
            if len(raw)%2 or len(raw)>48000 or not raw:return
            a=np.frombuffer(raw,dtype='<i2').astype('float32')*(1/32768.)
            self.n+=len(a)
        self.s.accept_waveform(16000,a)
        if drain:self.s.input_finished()
        changed=False
        while recognizer.is_ready(self.s):
            recognizer.decode_stream(self.s);changed=True
        if not changed and not drain:return
        text=recognizer.get_result(self.s).strip()
        endpoint=drain or recognizer.is_endpoint(self.s)
        if self.cut>len(text):self.cut=0
        tail=text[self.cut:].strip()
        if tail!=self.hyp:self.hyp=tail;self.since=self.n
        output=None
        if re.search(r'[\u3400-\u9fff]',tail):
            if not self.zh:output=dict(skip=True,chinese=True)
            self.zh=True
            self.cache=self.caption=''
            self.cut=len(text)
            self.beg=None
        elif tail and re.search(r'[A-Za-z]',tail):
            if self.beg is None:self.beg=max(0,self.n-11200)
            words=list(re.finditer(r"\S+",tail))
            # At a soft length limit, do not split a word between two cards.
            boundary=re.search(r'[.!?](?=\s|$)|[,;:](?=\s|$)',tail)
            cut=0
            if not endpoint:
                if boundary and (boundary.end()>=21 or tail[boundary.start()] in '.!?'):cut=boundary.end()
                elif len(words)>4:
                    # A gap in the token timeline is often the start of the next clause.
                    ts=recognizer.timestamps(self.s)
                    tok=recognizer.tokens(self.s)
                    for j in range(len(ts)-1,0,-1):
                        if ts[-1]-ts[j]>1.25:break
                        if ts[j]-ts[j-1]<.68 or not tok[j].startswith(' '):continue
                        suffix=''.join(tok[j:]).strip()
                        if suffix and tail.endswith(suffix):
                            where=len(tail)-len(suffix)
                            if len(tail[:where].split())>=4:
                                cut=where;break
                    if not cut and (len(words)>=13 or len(tail)>76):
                        cut=words[-1].start()
            final=bool(endpoint or cut)
            src=(tail[:cut] if cut else tail).strip()
            if self.zh and len(words)<4:src=''
            if len(words)>=4:self.zh=False
            src=src.lstrip('，。：；！？,.;:!? ')
            src=re.sub(r"\s+([,.?!:;])",r"\1",src)
            src=re.sub(r"(?i)\bgit[ -]?hub\b",'GitHub',src)
            src=re.sub(r"(?i)\bopen ?ai\b",'OpenAI',src)
            src=re.sub(r"(?i)\bchat ?gpt\b",'ChatGPT',src)
            if src and len(src)>=2 and re.search(r'[A-Za-z]',src):
                # Never make translation wait for the end of a sentence. Avoid translating half a subword.
                stable=src
                if not final:
                    tok=recognizer.tokens(self.s)
                    if tok and not tok[-1].startswith(' ') and self.n-self.since<2560:
                        stable=src.rsplit(' ',1)[0] if ' ' in src else ''
                    if len(stable)<=2 and self.n-self.since<2560:stable=''
                changed=stable!=self.cache and stable and not self.cache.startswith(stable)
                emit=final or (self.n-self.last>=4096 and changed)
                if item.get('behind') and not final:emit=False
                if emit:
                    asr=elapsed(t)
                    tr=(self.caption if self.caption and stable.rstrip('.,?!')==self.cache.rstrip('.,?!') else preview(stable,final)) or self.caption
                    if tr:self.caption=tr
                    output=dict(en=stable,zh=tr or '',lang='en',unit=self.id,preview=not final,
                                span=round((self.n-self.beg)/16),asr=asr,mt=elapsed(t)-asr)
                    self.cache=stable;self.last=self.n
            if cut:
                self.cut=len(text)-len(tail)+cut
                self.id+=1;self.beg=self.n;self.cache=self.caption='';self.last=-16000
        if endpoint:
            if not drain:recognizer.reset(self.s)
            self.cut=0;self.id+=1;self.hyp='';self.cache=self.caption='';self.last=-16000;self.beg=None;self.zh=False
        return output
def main():
    try:
        init()
        st=Stream()
        send(type='ready',t=elapsed(start),streaming=True)
    except Exception as ex:
        send(type='error',reason='请检查英语流式听译模型、本机翻译模型及 Python 运行环境。');return
    for line in sys.stdin.buffer:
        t=time.perf_counter()
        try:
            item=json.loads(line)
            if item.get('op')=='reset':
                st=Stream();continue
            data=st.step(item)
            if item.get('op')=='drain':st=Stream()
            send(type='line',key=item['key'],cost=elapsed(t),**(data or {'skip':True}))
        except Exception as ex:
            send(type='error',reason='stream '+type(ex).__name__);return
if __name__=='__main__':main()
