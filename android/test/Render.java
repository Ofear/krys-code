import dev.ofir.companion.Figure;
import java.awt.*; import java.awt.geom.*; import java.awt.image.BufferedImage; import java.io.File;
public class Render implements Figure.Pen {
  Graphics2D g; Render(Graphics2D g){this.g=g;}
  static Color c(int a){return new Color(a,true);}
  public void facet(float[] p,int[] cs,float[] st,float a,float b){Color[] k=new Color[cs.length];for(int i=0;i<k.length;i++)k[i]=c(cs[i]);
    Path2D q=new Path2D.Float();q.moveTo(p[0],p[1]);q.lineTo(p[2],p[3]);q.lineTo(p[4],p[5]);q.closePath();g.setPaint(new LinearGradientPaint(0,a,0,b,st,k));g.fill(q);}
  public void glow(float x,float y,float r,int k){g.setPaint(new RadialGradientPaint(x,y,r,new float[]{0,1},new Color[]{c(k),c(k&0xFFFFFF)}));g.fill(new Ellipse2D.Float(x-r,y-r,2*r,2*r));}
  void st(float w,int k){g.setPaint(c(k));g.setStroke(new BasicStroke(w,BasicStroke.CAP_ROUND,BasicStroke.JOIN_ROUND));}
  public void line(float a,float b,float x,float y,float w,int k){st(w,k);g.draw(new Line2D.Float(a,b,x,y));}
  public void ring(float x,float y,float r,float w,int k){st(w,k);g.draw(new Ellipse2D.Float(x-r,y-r,2*r,2*r));}
  static void at(Graphics2D g,int x,int y,int s,float t,float spin,int state,float l){Graphics2D h=(Graphics2D)g.create();h.translate(x,y);h.scale(s/100.0,s/100.0);Figure.draw(new Render(h),t,spin,state,l);}
  static Graphics2D gr(BufferedImage b){Graphics2D g=b.createGraphics();g.setRenderingHint(RenderingHints.KEY_ANTIALIASING,RenderingHints.VALUE_ANTIALIAS_ON);g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL,RenderingHints.VALUE_STROKE_PURE);return g;}
  public static void main(String[] a)throws Exception{
    String[] n={"Idle","Listening","Thinking","Speaking","Problem"};
    BufferedImage b=new BufferedImage(1500,680,1);Graphics2D g=gr(b);g.setFont(new Font("SansSerif",0,24));
    for(int i=0;i<5;i++){at(g,i*300,0,300,1.3f+i*.37f,.3f+i*.5f,i,.6f);at(g,i*300+90,370,120,2.9f+i,1.1f+i*.8f,i,.2f);g.setColor(Color.WHITE);g.drawString(n[i],i*300+150-g.getFontMetrics().stringWidth(n[i])/2,335);}
    g.setPaint(new Color(0xE9E4DA));g.fillRect(0,530,1500,150);for(int i=0;i<5;i++)at(g,i*300+85,540,130,4f+i,i,i,.4f);
    javax.imageio.ImageIO.write(b,"png",new File(a[0]));
    BufferedImage ic=new BufferedImage(192,192,2);g=gr(ic);g.setColor(new Color(0x0A0F1E));g.fill(new RoundRectangle2D.Float(0,0,192,192,84,84));at(g,6,6,180,1.3f,.3f,0,0);
    javax.imageio.ImageIO.write(ic,"png",new File(a[1]));}
}
