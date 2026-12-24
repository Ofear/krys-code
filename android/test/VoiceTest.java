package dev.ofir.companion;
import java.io.*; import java.net.*; import java.util.*; import java.util.concurrent.*; import org.json.*;
/** Runs the voice client against a small WebSocket server. */
public class VoiceTest {
  static int bad=0; static void ok(boolean b,String n){System.out.println((b?"PASS ":"FAIL ")+n);if(!b)bad++;}
  static List<JSONObject> got=Collections.synchronizedList(new ArrayList<JSONObject>()); static volatile String auth,mode; static volatile boolean pong;
  static void send(OutputStream o,int first,byte[] d)throws IOException{o.write(first);if(d.length<126)o.write(d.length);else if(d.length<65536){o.write(126);o.write(d.length>>8);o.write(d.length);}else{o.write(127);for(int i=56;i>=0;i-=8)o.write((int)((long)d.length>>i));}o.write(d);o.flush();}
  static void text(OutputStream o,JSONObject j)throws Exception{send(o,0x81,j.toString().getBytes("UTF-8"));}
  static void serve(Socket s)throws Exception{DataInputStream in=new DataInputStream(s.getInputStream());OutputStream o=s.getOutputStream();String k="";StringBuilder l=new StringBuilder();
    while(true){int c=in.read();if(c=='\n'){String h=l.toString().trim();l.setLength(0);if(h.isEmpty())break;if(h.startsWith("Sec-WebSocket-Key:"))k=h.substring(18).trim();if(h.startsWith("Authorization:"))auth=h;}else l.append((char)c);}
    if(mode.equals("401")){byte[] b="{\"error\":{\"message\":\"bad key\"}}".getBytes();o.write(("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: "+b.length+"\r\n\r\n").getBytes());o.write(b);o.flush();return;}
    String acc=java.util.Base64.getEncoder().encodeToString(java.security.MessageDigest.getInstance("SHA-1").digest((k+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes()));
    o.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nsec-websocket-accept: "+acc+"\r\n\r\n").getBytes());o.flush();text(o,new JSONObject().put("type","session.created"));int n=0;
    while(true){int a=in.readUnsignedByte();long q=in.readUnsignedByte()&127;if(q==126)q=in.readUnsignedShort();else if(q==127)q=in.readLong();byte[] m=new byte[4],d=new byte[(int)q];in.readFully(m);in.readFully(d);for(int i=0;i<d.length;i++)d[i]^=m[i&3];
      if((a&15)==10){pong=true;continue;}JSONObject j=new JSONObject(new String(d,"UTF-8"));got.add(j);
      if("effort".equals(j.optString("event_id"))){text(o,new JSONObject().put("type","error").put("error",new JSONObject().put("event_id","effort").put("message","unsupported")));continue;}
      if(!j.getString("type").equals("response.create"))continue;n++;if(mode.equals("drop")){mode="ok";s.close();return;}
      if(mode.equals("fail2")&&n==2){text(o,new JSONObject().put("type","response.done").put("response",new JSONObject().put("status","failed").put("status_details",new JSONObject().put("error",new JSONObject().put("message","no quota")))));continue;}
      send(o,0x89,"hi".getBytes());byte[] pcm=new byte[60001];Arrays.fill(pcm,(byte)(n*37));byte[] e=new JSONObject().put("type","response.output_audio.delta").put("delta",java.util.Base64.getEncoder().encodeToString(pcm)).toString().getBytes("UTF-8");
      send(o,0x01,Arrays.copyOf(e,500));send(o,0x80,Arrays.copyOfRange(e,500,e.length));
      if(mode.equals("hang"))continue;
      text(o,new JSONObject().put("type","response.output_audio.done"));text(o,new JSONObject().put("type","response.done").put("response",new JSONObject().put("status","completed").put("status_details",JSONObject.NULL)));}}
  static class S implements RealtimeVoice.Sink{List<String> log=Collections.synchronizedList(new ArrayList<String>());public void audio(byte[] p){log.add("a"+p.length+"/"+p[0]);}public void sentenceEnd(){log.add("end");}public void failed(String w,List<String> u){log.add("fail "+w+" "+u);}}
  public static void main(String[] x)throws Exception{final ServerSocket ss=new ServerSocket(0,9,InetAddress.getByName("127.0.0.1"));Thread t=new Thread(()->{while(true)try{final Socket s=ss.accept();new Thread(()->{try{serve(s);}catch(Exception e){}}).start();}catch(Exception e){}});t.setDaemon(true);t.start();
    String u="ws://127.0.0.1:"+ss.getLocalPort()+"/v1/realtime?model=m";
    mode="ok";S s=new S();RealtimeVoice v=new RealtimeVoice(u,"key","cedar","Male.",s);v.start();v.say("One.");v.say("שתיים.");v.finish();v.join(5000);
    ok(s.log.toString().equals("[a60001/37, end, a60001/74, end]"),"sentences spoken in order, large split messages: "+s.log);
    ok(auth.equals("Authorization: Bearer key")&&pong,"signs in, answers pings");
    JSONObject o=got.get(0).getJSONObject("session").getJSONObject("audio").getJSONObject("output");ok(o.getString("voice").equals("cedar")&&got.get(3).toString().contains("שתיים."),"voice and Hebrew text sent");
    mode="fail2";s=new S();v=new RealtimeVoice(u,"key","marin","",s);v.start();v.say("A");v.say("B");v.say("C");v.finish();v.join(5000);ok(s.log.toString().equals("[a60001/37, end, fail no quota [B, C]]"),"failure hands the rest to the phone: "+s.log);
    mode="drop";s=new S();v=new RealtimeVoice(u,"key","marin","",s);v.start();v.say("A");v.say("B");v.finish();v.join(5000);ok(s.log.toString().equals("[a60001/37, end, a60001/74, end]"),"reconnects after a dropped line: "+s.log);
    mode="401";s=new S();v=new RealtimeVoice(u,"key","marin","",s);v.start();v.say("A");v.join(5000);ok(s.log.toString().equals("[fail bad key [A]]"),"refused key: "+s.log);
    mode="hang";s=new S();v=new RealtimeVoice(u,"key","marin","",s);v.start();v.say("A");Thread.sleep(600);v.cancel();v.join(1500);ok(!v.isAlive()&&s.log.size()==1,"stop is immediate and silent: "+v.isAlive()+" "+s.log);
    boolean r=false;try{new WebSocket("ws://example.com/","k");}catch(IOException e){r=e.getMessage().contains("secure");}ok(r,"never sends a key unencrypted");
    Echo e=new Echo();byte[] p=new byte[96000];new Random(1).nextBytes(p);double in=0,out=0;for(int i=0;i<p.length;i+=2){int q=(p[i]&255)|p[i+1]<<8;in+=(double)q*q;}e.apply(p);for(int i=0;i<p.length;i+=2){int q=(p[i]&255)|p[i+1]<<8;out+=(double)q*q;}double g=Math.sqrt(out/in);ok(g>.6&&g<1.1,"futuristic effect keeps its loudness: "+Math.round(g*100)+"%");
    System.exit(bad);}
}
