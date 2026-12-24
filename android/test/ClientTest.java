import dev.ofir.companion.*; import com.sun.net.httpserver.*; import java.net.*; import java.util.*; import java.util.concurrent.*; import org.json.*;
public class ClientTest {
  static List<JSONObject> got=Collections.synchronizedList(new ArrayList<JSONObject>()); static Queue<String> script=new ConcurrentLinkedQueue<>();
  static String ev(String j){return "event: x\ndata: "+j+"\n\n";}
  static String text(int i,String...d){String s=ev("{\"type\":\"content_block_start\",\"index\":"+i+",\"content_block\":{\"type\":\"text\",\"text\":\"\"}}");for(String x:d)s+=ev("{\"type\":\"content_block_delta\",\"index\":"+i+",\"delta\":{\"type\":\"text_delta\",\"text\":"+JSONObject.quote(x)+"}}");return s+ev("{\"type\":\"content_block_stop\",\"index\":"+i+"}");}
  static String end(String r){return ev("{\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\""+r+"\"}}")+ev("{\"type\":\"message_stop\"}");}
  static void ok(boolean b,String n){System.out.println((b?"PASS ":"FAIL ")+n);if(!b)System.exitValue=1;}
  static class System{static int exitValue;static java.io.PrintStream out=java.lang.System.out;}
  public static void main(String[] a)throws Exception{
    HttpServer s=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);s.setExecutor(Executors.newCachedThreadPool());
    s.createContext("/",x->{try{String q=new String(x.getRequestBody().readAllBytes(),"ISO-8859-1");if(!q.startsWith("--"))q=new String(q.getBytes("ISO-8859-1"),"UTF-8");got.add((q.startsWith("--")?new JSONObject().put("raw",q).put("_t",x.getRequestHeaders().getFirst("Content-type")):q.isEmpty()?new JSONObject():new JSONObject(q)).put("_p",x.getRequestURI().toString()).put("_a",""+x.getRequestHeaders().getFirst("Authorization")).put("_x",""+x.getRequestHeaders().getFirst("x-api-key")));String r=script.remove();
      if(r.startsWith("!")){byte[] b=r.substring(4).getBytes();x.sendResponseHeaders(Integer.parseInt(r.substring(1,4)),b.length);x.getResponseBody().write(b);}
      else{x.sendResponseHeaders(200,0);x.getResponseBody().write(r.replace("~SLOW~","").getBytes("UTF-8"));x.getResponseBody().flush();if(r.contains("~SLOW~"))Thread.sleep(8000);}x.close();}catch(Exception e){}});s.start();
    ChatClient c=new ChatClient(Provider.ALL[0],"http://127.0.0.1:"+s.getAddress().getPort());
    final StringBuilder st=new StringBuilder();final int[] se={0};ChatClient.Listener l=new ChatClient.Listener(){public void onText(String d){st.append(d);}public void onSearch(){se[0]++;}};
    script.add(ev("{\"type\":\"message_start\",\"message\":{}}")+ev("{\"type\":\"ping\"}")+text(0,"Hello ","שלום.")+end("end_turn"));
    ok(c.fork().ask("k","m","sys",true,"hi",l).equals("Hello שלום.")&&st.toString().equals("Hello שלום."),"streams text and Hebrew");
    script.add(text(0,"Checking.")+ev("{\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"server_tool_use\",\"id\":\"s1\",\"name\":\"web_search\",\"input\":{}}}")+ev("{\"type\":\"content_block_delta\",\"index\":1,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\\\"query\\\":\"}}")+ev("{\"type\":\"content_block_delta\",\"index\":1,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"\\\"x\\\"}\"}}")+end("pause_turn"));
    script.add(ev("{\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"web_search_tool_result\",\"tool_use_id\":\"s1\",\"content\":[]}}")+text(1,"It is sunny.")+end("end_turn"));
    String r=c.fork().ask("k","m","sys",true,"weather",l);JSONArray m=got.get(2).getJSONArray("messages");
    ok(r.equals("Checking. It is sunny.")&&se[0]==1,"search and pause_turn: "+r);
    ok(m.length()==4&&m.getJSONObject(3).getJSONArray("content").getJSONObject(1).getJSONObject("input").getString("query").equals("x"),"paused turn sent back intact");
    ok(got.get(1).getJSONArray("messages").length()==3&&c.historySize()==4,"follow-ups carry history");
    script.add("!401{}");try{c.fork().ask("k","m","s",false,"q",l);ok(false,"401");}catch(ChatClient.ApiException e){ok(e.status==401,"bad key: "+e.getMessage());}
    script.add("!400{\"error\":{\"message\":\"credit too low\"}}");try{c.fork().ask("k","m","s",false,"q",l);ok(false,"400");}catch(ChatClient.ApiException e){ok(e.getMessage().equals("credit too low"),"API message shown");}
    script.add(text(0,"half"));try{c.fork().ask("k","m","s",false,"q",l);ok(false,"drop");}catch(java.io.IOException e){ok(true,"dropped stream reported");}
    script.add(end("refusal"));ok(c.fork().ask("k","m","s",false,"q",l).startsWith("Sorry"),"refusal");
    ok(c.historySize()==4,"failed turns not remembered");
    // a stopped answer must not hold up the next question, nor end up in the history
    script.add(text(0,"wait")+"~SLOW~");final ChatClient f=c.fork();Thread w=new Thread(()->{try{f.ask("k","m","s",false,"old",l);}catch(Exception e){}});w.start();Thread.sleep(500);f.cancel();
    script.add(text(0,"again")+end("end_turn"));long t0=java.lang.System.nanoTime();ok(c.fork().ask("k","m","s",false,"new",l).equals("again")&&java.lang.System.nanoTime()-t0<1000000000L,"new question works right after a stop");
    w.join(12000);ok(c.historySize()==6,"stopped answer not remembered");
    String u="http://127.0.0.1:"+s.getAddress().getPort();
    ChatClient o=new ChatClient(Provider.ALL[1],u);se[0]=0;
    script.add(ev("{\"type\":\"response.created\",\"response\":{}}")+ev("{\"type\":\"response.web_search_call.in_progress\"}")+ev("{\"type\":\"response.output_text.delta\",\"delta\":\"Rainy \"}")+ev("{\"type\":\"response.output_text.delta\",\"delta\":\"today.\"}")+ev("{\"type\":\"response.completed\",\"response\":{}}"));
    r=o.fork().ask("ok","gpt","sys",true,"w",l);JSONObject g=got.get(got.size()-1);
    ok(r.equals("Rainy today.")&&se[0]==1&&g.getString("_p").equals("/responses")&&g.getString("_a").equals("Bearer ok")&&g.getString("_x").equals("null")&&g.has("tools"),"OpenAI: answer, search, auth");
    script.add(ev("{\"type\":\"response.failed\",\"response\":{\"error\":{\"message\":\"no quota\"}}}"));try{o.fork().ask("k","m","s",true,"q",l);ok(false,"fail");}catch(java.io.IOException e){ok(e.getMessage().equals("no quota"),"OpenAI: failure message");}
    ChatClient m2=new ChatClient(Provider.ALL[2],u);
    script.add(ev("{\"choices\":[{\"delta\":{\"role\":\"assistant\",\"content\":null}}]}")+ev("{\"choices\":[{\"delta\":{\"content\":\"Shalom\"},\"finish_reason\":\"stop\"}]}")+"data: [DONE]\n\n");
    r=m2.fork().ask("gk","gem","sys",true,"q",l);g=got.get(got.size()-1);
    ok(r.equals("Shalom")&&g.getString("_p").equals("/chat/completions")&&!g.has("tools")&&g.getJSONArray("messages").getJSONObject(0).getString("role").equals("system"),"Gemini: answer, no unsupported search");
    script.add("!400[{\"error\":{\"code\":400,\"message\":\"API key not valid\"}}]");try{m2.fork().ask("k","m","s",false,"q",l);ok(false,"gem");}catch(java.io.IOException e){ok(e.getMessage().equals("API key not valid"),"Gemini: list-shaped error");}
    ChatClient or=new ChatClient(Provider.ALL[3],u);
    script.add(": OPENROUTER PROCESSING\n\n"+ev("{\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}")+ev("{\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}")+ev("{\"choices\":[],\"usage\":{}}")+"data: [DONE]\n\n");
    ok(or.fork().ask("k","m","s",true,"q",l).equals("Hi")&&got.get(got.size()-1).getJSONArray("tools").getJSONObject(0).getString("type").equals("openrouter:web_search"),"OpenRouter: keep-alives, search");
    script.add(ev("{\"choices\":[{\"delta\":{\"content\":\"H\"}}]}")+ev("{\"error\":{\"message\":\"upstream died\"}}"));try{or.fork().ask("k","m","s",false,"q",l);ok(false,"mid");}catch(java.io.IOException e){ok(e.getMessage().equals("upstream died"),"OpenRouter: error mid-answer");}
    ChatClient cu=new ChatClient(Provider.ALL[4],u);script.add(ev("{\"choices\":[{\"delta\":{\"content\":\"Local\"},\"finish_reason\":\"stop\"}]}"));
    ok(cu.fork().ask("","m","s",false,"q",l).equals("Local")&&got.get(got.size()-1).getString("_a").equals("null"),"Custom: works without a key");
    script.add("{\"data\":[{\"id\":\"models/old\",\"created\":1},{\"id\":\"text-embedding-3\",\"created\":9},{\"id\":\"new\",\"created\":5}]}");ok(cu.models("").toString().equals("[new, old]"),"model list");
    int bad=0;for(String b:new String[]{"http://example.com/v1","192.168.1.2","ftp://10.0.0.1","http://10.0.0.1.evil.com"})try{Provider.checkBase(b);}catch(IllegalArgumentException e){bad++;}
    ok(bad==4&&Provider.checkBase("http://192.168.1.20:11434/v1/").equals("http://192.168.1.20:11434/v1")&&Provider.checkBase("https://x.com/v1/chat/completions").equals("https://x.com/v1"),"address checks");
    script.add("{\"text\":\" מה השעה? \",\"languages\":[{\"code\":\"he\"}]}");String[] h=o.fork().transcribe("ok",new byte[]{1,2,3});g=got.get(got.size()-1);String raw=g.getString("raw"),bd=g.getString("_t").replace("multipart/form-data; boundary=","");
    ok(h[0].equals("מה השעה?")&&h[1].equals("he")&&g.getString("_p").equals("/audio/transcriptions")&&raw.split("--"+bd,-1).length==6&&raw.endsWith("--"+bd+"--\r\n")&&raw.contains("\r\n\r\n\u0001\u0002\u0003\r\n"),"transcription: Hebrew detected, upload well formed");
    script.add("{\"text\":\"hm\",\"languages\":[]}");ok(o.fork().transcribe("ok",new byte[2])[1].equals(""),"transcription: uncertain language");
    java.util.Random rn=new java.util.Random(4);
    for(double[] k:new double[][]{{30,0},{250,0},{700,0}}){Endpoint e=new Endpoint();int st1=0,f1=0;while(st1<2){double t=f1*.02;boolean talk=t>1&&t<4&&!(t>2&&t<2.7);st1=e.push((talk?k[0]*5+900:k[0])*(.8+.4*rn.nextDouble()));f1++;}ok(st1==2&&f1*.02>4.9&&f1*.02<7,"question ends after a pause, room noise "+(int)k[0]+": "+Math.round(f1*2)/100.0+" s");}
    Endpoint z=new Endpoint();int zs=0;while(zs<2)zs=z.push(40+20*rn.nextDouble());ok(zs==3,"silence is ignored");
    // the look-act-check loop, in each provider's format
    final List<String> ran=new ArrayList<>();ChatClient.Tools tl=new ChatClient.Tools(){public JSONArray specs()throws JSONException{return ToolSpecs.build(true,true);}public ChatClient.Result run(String n,JSONObject ar){ran.add(n+ar);return new ChatClient.Result("ok "+n,n.equals("see_screen")?"SlBH":null);}};
    script.add(ev("{\"type\":\"response.output_item.done\",\"item\":{\"type\":\"reasoning\",\"id\":\"r1\",\"encrypted_content\":\"E\"}}")+ev("{\"type\":\"response.output_item.done\",\"item\":{\"type\":\"function_call\",\"id\":\"f1\",\"call_id\":\"c1\",\"name\":\"see_screen\",\"arguments\":\"{}\"}}")+ev("{\"type\":\"response.completed\",\"response\":{}}"));
    script.add(ev("{\"type\":\"response.output_item.done\",\"item\":{\"type\":\"function_call\",\"call_id\":\"c2\",\"name\":\"tap\",\"arguments\":\"{\\\"id\\\":3}\"}}")+ev("{\"type\":\"response.completed\",\"response\":{}}"));
    script.add(ev("{\"type\":\"response.output_text.delta\",\"delta\":\"Paused.\"}")+ev("{\"type\":\"response.completed\",\"response\":{}}"));
    o.clear();r=o.fork().ask("k","gpt-6.1-terra","s",true,"pause it",tl,l);g=got.get(got.size()-1);JSONArray in=g.getJSONArray("input");
    ok(r.equals("Paused.")&&ran.toString().equals("[see_screen{}, tap{\"id\":3}]")&&in.length()==6&&in.getJSONObject(1).getString("type").equals("reasoning")&&in.getJSONObject(3).getJSONArray("output").getJSONObject(1).getString("image_url").endsWith("SlBH")&&in.getJSONObject(5).getString("call_id").equals("c2")&&g.getJSONObject("reasoning").getString("effort").equals("low"),"OpenAI: three steps with a screenshot");
    ok(o.historySize()==2,"screens aren't kept in the conversation");
    ran.clear();script.add(text(0,"Looking.")+ev("{\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"tool_use\",\"id\":\"t1\",\"name\":\"see_screen\",\"input\":{}}}")+end("tool_use"));script.add(text(0,"A cat.")+end("end_turn"));
    r=c.fork().ask("k","m","s",true,"what is this",tl,l);JSONArray ms=got.get(got.size()-1).getJSONArray("messages");JSONObject tr=ms.getJSONObject(ms.length()-1).getJSONArray("content").getJSONObject(0);
    ok(r.equals("Looking. A cat.")&&tr.getString("tool_use_id").equals("t1")&&tr.getJSONArray("content").getJSONObject(1).getJSONObject("source").getString("data").equals("SlBH"),"Claude: tool step with a screenshot: "+r);
    ran.clear();script.add(ev("{\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"g1\",\"type\":\"function\",\"extra_content\":{\"google\":{\"thought_signature\":\"SIG\"}},\"function\":{\"name\":\"volume\",\"arguments\":\"{\\\"lev\"}}]}}]}")+ev("{\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"el\\\":30}\"}}]}}]}")+ev("{\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"g2\",\"function\":{\"name\":\"see_screen\",\"arguments\":\"{}\"}}]},\"finish_reason\":\"tool_calls\"}]}")+"data: [DONE]\n\n");script.add(ev("{\"choices\":[{\"delta\":{\"content\":\"Done\"},\"finish_reason\":\"stop\"}]}"));
    m2.clear();r=m2.fork().ask("k","m","s",false,"quieter",tl,l);ms=got.get(got.size()-1).getJSONArray("messages");
    ok(r.equals("Done")&&ran.toString().equals("[volume{\"level\":30}, see_screen{}]")&&ms.getJSONObject(2).getJSONArray("tool_calls").getJSONObject(0).getJSONObject("extra_content").getJSONObject("google").getString("thought_signature").equals("SIG")&&ms.getJSONObject(3).getString("tool_call_id").equals("g1")&&ms.getJSONObject(5).getString("role").equals("user"),"Gemini: split call, two at once, signature returned");
    script.add("!400{\"error\":{\"message\":\"model does not support tools\"}}");script.add(ev("{\"choices\":[{\"delta\":{\"content\":\"Plain\"},\"finish_reason\":\"stop\"}]}"));
    ok(cu.fork().ask("","m","s",false,"q",tl,l).equals("Plain")&&!got.get(got.size()-1).has("tools"),"small models still answer without tools");
    int wrong=0;for(String z1:new String[]{"Send","שליחה","Place order","Pay ₪40","Delete chat","מחק הודעה","לתשלום","Uninstall","Allow","Call"})if(!Guard.risky(z1)){wrong++;java.lang.System.out.println("missed "+z1);}for(String z1:new String[]{"Play","Pause","השהה","Search","Full screen","הגדרות וידאו","Next video"})if(Guard.risky(z1)){wrong++;java.lang.System.out.println("false alarm "+z1);}
    ok(wrong==0&&Guard.risky("Buy now with one click and get it delivered to your home by tomorrow evening, free of charge")&&Guard.guarded("com.ideomobile.hapoalim")&&Guard.guarded("com.android.settings")&&!Guard.guarded("com.google.android.youtube")&&!Guard.guarded("com.whatsapp"),"risky buttons and apps are recognised");
    ok(Guard.link("https://a.b")&&Guard.link("tel:123")&&!Guard.link("intent://x")&&!Guard.link("javascript:1")&&!Guard.link("file:///sdcard/a"),"only safe kinds of link");
    Speech p=new Speech();ok(p.push("It costs 3.5")==null&&p.push(" dollars. And").equals("It costs 3.5 dollars.")&&p.rest().equals("And"),"sentence cutting");
    ok(Speech.clean("**Hi** [a](https://b.c)").equals("Hi a")&&Speech.isHebrew("מה שלומך Claude"),"markdown and Hebrew detection");
    java.lang.System.exit(System.exitValue);}
}
