"""Parametric cut. All lengths are in the model's existing draft space."""
import numpy as np
from numpy import exp, sin, cos, pi, sqrt, abs

def mix(a, b, t):
    return a + (b-a)*t

def smooth(a):
    t = np.clip(a,0,1)
    return t*t*(3-2*t)

def bell(x,w):
    return exp(-(x/w)**2)

def fold(x,w):
    return bell(x,w)-.63*bell(x-1.42*w,w*.83)

def vec(*args):
    return np.stack(np.broadcast_arrays(*args),axis=-1)

def grid(n,m):
    return np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1))

def unit(v):
    return v / np.maximum(1e-8,np.linalg.norm(v,axis=-1,keepdims=True))

class Cut:
    def __init__(self, uv):
        self.uv=uv
        self.grid={}

    def patch(self,name,xyz,flip=False,start=0,shade=1,rib=0,chart=None):
        rows,cols=xyz.shape[:2]
        n=rows*cols
        ids=np.arange(n).reshape(rows,cols)
        a,b,c,d=ids[:-1,:-1],ids[:-1,1:],ids[1:,:-1],ids[1:,1:]
        faces=np.stack((a,b,c,b,d,c),axis=-1).reshape(-1,3)
        if flip: faces=faces[:,::-1]
        if chart is None:
            chart=self.uv[name][start:start+n] if name in ['front','back','hood','rim'] else np.zeros((n,2))
        info=vec(*[np.broadcast_to(k,(rows,cols)) for k in (shade,rib)]).reshape(-1,2)
        panels=self.grid.setdefault(name,[])
        panels.append((xyz.reshape(-1,3),chart.reshape(-1,2),info,faces+sum(len(c[0]) for c in panels)))

    def cord(self,name,path,radius,shade=.86):
        tangent=unit(np.gradient(path,axis=0))
        up=np.broadcast_to([0,0,1],path.shape).copy()
        if np.max(abs(tangent[:,2]))>.93:
            up=np.broadcast_to([0,1,0],path.shape)
        a=unit(np.cross(tangent,up))
        b=np.cross(tangent,a)
        t=np.linspace(0,pi*2,7)[None,:,None]
        self.patch(name,path[:,None,:]+radius*(cos(t)*a[:,None,:]+sin(t)*b[:,None,:]),shade=shade)

    def finish(self):
        return {name:tuple(np.concatenate(group) for group in zip(*parts)) for name,parts in self.grid.items()}

class Garment:
    def __init__(self,key):
        self.spread=key=='T-Pose'
        self.held=key=='Held'
        self.rack=key=='Hanger'
        self.free=self.held or self.rack
        self.walk=key.startswith('Step')
        self.wave=key.startswith('Wave')
        self.p=int(key[-1])*pi/4 if self.walk or self.wave else 0

    def breeze(self,xyz):
        # A travelling pressure front. Transport connected panels together in
        # rest space, including seam returns, cords and pocket facings.
        x,y,z=np.moveaxis(xyz,-1,0)
        drop=smooth((y-120)/690)
        arm=smooth((abs(x)-225)/182)
        phase=self.p-.00694*x-1.36*drop-.31*arm-.23*z/140
        crest=exp(2.45*(cos(phase)-1))-.27
        trough=exp(3.1*(cos(phase+.99)-1))-.225
        free=smooth((y-151)/335)
        amplitude=(.22+.78*drop)*free
        ripple=(crest-.67*trough)*amplitude
        tension=.45+.55*smooth(abs(z)/108)
        return vec(x+free*(7*drop*sin(self.p-.63*arm)+5*ripple),
                   y-(5+7*arm)*ripple+2*amplitude*cos(phase+.42),
                   z+(32*tension+17*arm)*ripple+7*amplitude*sin(phase-.34))

    def balance(self,xyz,lag=0):
        if not self.walk: return xyz
        x,y,z=np.moveaxis(xyz,-1,0)
        t=smooth((y-180)/670)
        p=self.p-lag
        turn=(.101-.164*t)*sin(p-.27*t)+.009*sin(p*2-.2)
        y=y+8.5*cos(2*p-.63*t)+4.3*cos(p-.3)*x/265+1.7*sin(2*p-.83*t)*t
        return vec(x*cos(turn)-z*sin(turn)+12*cos(p-.24*t),y,x*sin(turn)+z*cos(turn))

    def support(self,x,y,z):
        a=abs(x)/232
        if self.held:
            # Spread the load of each grip across a short, flat section
            # of the shoulder seam. Tension decays into the hanging panels.
            grip=exp(-((a-.89)/.35)**4)
            fall=bell(y-143,273)
            y=y+fall*(30*bell(a,.54)-42*grip-23*a*a)+.038*x
        if self.rack:
            y=y-(17+8*bell(a-.71,.21))*bell(y-133,196)+.014*x*smooth((y-152)/410)
        return vec(x,y,z)

    def body(self,f,r,t,belt=0):
        a=abs(r)
        neck=np.minimum(a*2,1)
        collar=np.sqrt(np.clip(1-neck**2,0,1))
        shoulder=(np.maximum(0,(a-.5)*2))**1.95
        # Shared shoulder edge from the open oval throat to the armscye.
        top=131+(46 if f==1 else -31)*collar**1.25+51*shoulder
        width=237+12*bell(t-.52,.22)-11*bell(t-.28,.16)-10*smooth((t-.95)/.05)-5*belt
        if self.spread:width+=15*bell(t-.25,.25)
        if self.free:width-=8*bell(t-.57,.25)
        x=r*width
        y=mix(top,829,t)+68*belt
        y+=(2.3*sin(6*r+.25)+2.2*r)*t**3
        if self.free:y+=t*t*((26 if self.held else 14)*(1-r*r)+6*r)
        if self.spread:y-=a**2.7*(25+105*smooth(t/.43))*(1-smooth((t-.48)/.48))
        # The underarm follows a matching loop on each flat sleeve chart.
        arm=(91 if self.spread else 96)*np.maximum(0,sin(pi*np.clip(t/.48,0,1)))**.68
        upper=(102 if f==1 else 101)*collar
        radius=(137 if f==1 else 126)+5*bell(t-.48,.28)
        if self.free:radius=radius*(.68+.21*bell(t,.19))
        shaping=(1-np.maximum(0,1-np.clip(t/.214,0,1))**2.5)**.59
        curve=mix(upper,radius*sqrt(np.maximum(0,1-a**3.25)),shaping)
        z=sqrt(curve*curve+(arm*a**4)**2)
        drape=(8*fold(r-.67-.067*sin(4*t),.105)*bell(t-.58,.54)
              -6.7*fold(r+.58-.16*t,.125)*bell(t-.57,.49)
              +3.7*fold(r+.81-.044*cos(4*t),.084)*bell(t-.65,.4)
              +3.9*sin(9*r+2.6*t+.6*f)*t
              +6.7*fold(r-.25-.36*t,.152)*bell(t-.31,.27)
              -5.3*fold(r+.05-.32*t,.114)*bell(t-.64,.3))
        drape+=7.2*fold(a-.95+.76*(t-.46),.088)*bell(t-.48,.14)
        drape+=2.1*fold(t-.13-.38*(1-a),.04)*bell(a-.85,.14)
        gather=(3.3*sin(16*r+.9*sin(r*6)+2*t)+1.9*sin(28*r-4*t+f)+1.1*sin(37*r+5*t))*bell(t-.963,.078)
        drape+=.88*gather*(1-.86*belt)+2.9*fold(t-.979+.008*sin(12*r),.02)
        drape+=6.1*fold(a-.68+.49*(t-.73),.10)*bell(t-.78,.275)
        drape+=3.8*fold(a-.655-.57*(t-.088),.071)*bell(t-.16,.162)
        # Ease from the dropped armscye. A sharply defined crease under
        # each sleeve widens into a shallow fold as the grain turns.
        drape+=6.8*fold(a-.931+.33*(t-.27)+.018*r,.058)*bell(t-.34,.22)
        drape-=5.4*fold(a-.84+.24*(t-.28),.086)*bell(t-.38,.22)
        drape+=4.7*fold(t-.928+.037*sin(4.2*r+f),.026)*bell(a-.66,.29)
        drape+=3.3*fold(r+.43+.16*t,.073)*bell(t-.79,.21)
        drape-=4.3*fold(t-.13+.105*r,.042)*bell(a-.59,.22)
        drape+=4.1*fold(a-.716-.24*t,.086)*bell(t-.16,.139)
        drape+=4.7*fold(a-.55-.306*(t-.84),.054)*bell(t-.88,.103)
        drape+=3*fold(a-.58+.18*t,.061)*bell(t-.8,.15)
        if self.held:
            drape+=11*fold(a-.85+.49*t,.096)*bell(t-.24,.41)+7*fold(a-.83+.19*t,.117)+6*fold(t-.09-.31*(1-a),.063)*bell(a-.48,.27)
        if self.rack:
            drape+=9*fold(r+.5-.22*t,.083)-7*fold(r-.35+.23*t,.12)
        if self.walk:drape+=4.5*sin(9*r+self.p-.77*t)*t+2.6*sin(r*16)*sin(self.p*2-.6)*bell(t-.95,.12)
        z+=drape*smooth(t/.18)*smooth(z/54)
        z*=1-.045*smooth((t-.96)/.04)-.053*belt
        z+=1.3*sin(pi*belt)*smooth(z/45)
        shape=self.support(x,y,f*z)
        return self.balance(shape,.3*t*t)

    def arm(self,f,d,u,t,cuff):
        q=cos(pi*u)
        s=f*sin(pi*u)
        angle=f*pi*u
        root=self.body(f,u*0+d,u*.48)
        p=self.p-.14*t-.33*t*t
        swing=sin(p)*d if self.walk else 0
        lead=cos(p)*d if self.walk else 0
        # Centreline, flex and cross-section vary separately along the grain.
        lift=sin(t*pi)
        if self.spread:
            x=244+530*t+60*cuff
            y=253+16*t+17*lift-12*bell(t-.74,.18)+d*4*t+3*cuff
            z=-15*lift+32*t*t+5*d*t
            tilt=pi*.5-.075+.084*cos(pi*t)
        elif self.free:
            x=235+(96 if self.rack else 132)*t+27*lift+31*bell(t-.29,.20)-9*d*t+6*cuff
            y=(288 if self.rack else 257)+(545 if self.rack else 569)*t-14*lift+62*cuff+d*9*t
            z=13*lift+18*d*t+19*t*t
            tilt=.33-.27*smooth(t/.73)
        else:
            x=239+(166 if self.walk else 220)*t-8*lift+6*bell(t-.24,.19)+13*cuff+8*swing*t
            y=298+546*t-9*lift+2.4*d*t
            elbow=smooth((t-.39)/.43)
            z=70*t-34*lift+6*d*t+36*t*t
            if self.walk:
                # Pivot from shoulder and elbow. Forearm lags the lead arm,
                # shortening the vertical drop as the sleeve swings forward.
                angle_arm=.312*swing
                flexion=.164+.086*np.maximum(0,swing)-.065*lead
                z=35*t+545*t*sin(angle_arm)+235*elbow*sin(flexion)+5*t*d
                y-=t*545*(1-cos(angle_arm))+elbow*232*(cos(angle_arm)-cos(angle_arm+flexion))
            tilt=.39+.07*lift-.17*t

        flex=0 if self.spread or self.free else .036+.207*t+.32*swing-.064*lead*t
        if not self.spread and not self.free:
            y+=61*cuff*cos(flex)
            z+=61*cuff*sin(flex)
        radius=85-32*t+2.9*lift+5*bell(t-.915,.066)-11*smooth((t-.964)/.036)
        if self.free:radius*=.94
        if self.spread:radius=96-31*t-9*t*t+7*bell(t-.91,.06)-11*smooth((t-.965)/.035)
        elbow=t-.56+.10*q-.045*s+.025*d
        compression=-9.2*fold(elbow,.058)*(.5+.5*cos(angle+1)**2)
        compression+=4.4*fold(t-.72-.088*q+.08*s-.022*d,.057)
        compression-=6.5*fold(t-.868+.065*q+.047*s+.02*d,.038)
        compression+=4*fold(t-.95+.033*q-.019*s,.029)
        compression+=3.5*sin(4*angle+3.1*t+d)*bell(t-.86,.14)
        compression+=4.4*sin(angle*3-2*t+.45*d)*bell(t-.44,.32)
        compression+=4.5*fold(t-.27-.055*q-.092*s,.055)*(.5+.5*d*s)
        compression+=4*fold(t-.675+.07*q+.021*s,.039)*(.5-.5*q)
        compression+=lead*3.5*bell(elbow,.085)
        compression-=4.2*fold(t-.815-.052*q+.053*s,.029)*(.64+.36*cos(angle*2))
        compression+=4.7*fold(t-.42+.11*s+.021*d,.041)*(.5+.5*q)
        compression-=6*fold(t-.375-.13*q-.065*s,.06)*(.55+.45*s*s)
        compression+=5.8*fold(t-.59-.075*q+.16*s,.042)*(.55+.45*s*s)
        if self.spread:
            compression+=4.2*fold(elbow-.082,.043)*(.4+.6*s*s)
        radius+=compression*(.68 if self.free else .73 if self.spread else 1)*(1-smooth((t-.95)/.05))
        radius-=1.4*cuff
        xyz=vec(d*(x+cos(tilt)*q*radius),y-sin(tilt)*q*radius-sin(flex)*s*radius,z+cos(flex)*s*radius)
        end=self.balance(xyz,.1*t)
        if self.spread:
            start=root+vec(d*524*t,t*(20+16*q),-t*21*s)
        else:
            outer=268*t+17*(1-exp(-t*24))*exp(-t*3)
            inner=183*t**1.48
            extension=mix(inner,outer,.5+.5*q)
            # Match the transverse scale across the sewn armhole. Ease
            # out the sleeve head without changing either chart or outline.
            extension+=255*t*exp(-t/.092)*sin(pi*u)**2
            if self.free:extension*=.72
            start=root+vec(d*extension,t*(512+152*q-19*q*q),t*(120*swing-14*s))
        blend=smooth(t/(.25 if self.spread else .67))
        return mix(start,end,blend[...,None])

    def rear(self,r,v):
        # The top course lies behind the nape. Its centre falls lower than the
        # two folded corners. The bottom course curls under into the neckline.
        a=abs(r)
        arc=cos(r*pi/2)
        width=92+39*v+28*sin(pi*v)+7*bell(v-.63,.24)*sin(pi*v)
        x=width*sin(r*pi*.5)+3.6*sin(pi*v)*arc
        # The rolled opening falls away from the neckline. The pocket
        # below it returns to the back surface, not to a horizontal plane.
        lip=67+48*arc**1.12+5*r+9*sin(3*r)*arc
        tail=131+162*arc**1.28+5*sin(3*r)*arc
        y=mix(lip,tail,v)+37*bell(v-.81,.24)*arc-12*bell(v-1,.086)*arc
        depth=139+74*(1-v)**1.08+34*sin(pi*v)
        z=-26*(1-v)-depth*arc**.55
        z-=38*arc*(1-arc**4)*smooth(v/.64)
        z+=7*fold(v-.47-.14*r,.137)*arc+5.3*sin(6*r+.62)*arc*sin(pi*v)
        z+=4*fold(v-.09,.052)*arc+6*fold(v-.22+.19*r,.102)*arc*sin(pi*v)
        # Leave a little slack between the rolled hem and the pouch. Bias
        # the returning diagonal across the side folds, away from the seam.
        z+=8*fold(v-.365+.18*r,.081)*arc**.6
        x+=r*7*fold(v-.4+.13*r,.092)*sin(pi*v)*arc**.45
        y+=9*fold(v-.38+.15*r,.11)*sin(pi*v)*arc**.5
        return vec(x,y,z)

    def facing(self,d,s,w):
        # s follows the V up from the crossover. w runs down to the neckline.
        spread=sin(s*pi*.5)
        lip=vec(d*(92*spread-27*(1-s)),175-108*spread**.79+5*s*d+4*sin(2*pi*s)+7*sin(pi*s)+d*5*sin(pi*s),
                (125+9*d)*(1-s**1.28)-26*s)
        base=vec(d*(131*spread-21*(1-s)),131+48*cos(s*pi*.5)**1.55+10*bell(s-.38,.24),
                 (113+6*d)*cos(s*pi*.5))
        edge=mix(lip,base,w[...,None])
        bulk=sin(pi*w)*sin(pi*s)
        side=sin(pi*w)*s**3
        edge+=vec(d*(43*bulk+25*side),2*bulk,24*bulk)
        edge+=vec(8*d,-11,11)*(fold(w-.23,.13)*sin(pi*s))[...,None]
        edge+=vec(4*d,-4,6)*(fold(w-.51+.18*s,.095)*sin(pi*s)*sin(pi*w))[...,None]
        # A returning fold at the shoulder, above the lower seam allowance.
        flank=smooth((s-.27)/.57)
        curve=bell(w-.51-.12*s,.24)*flank*sin(pi*w)
        recess=bell(w-.75,.138)*sin(pi*s)*smooth((s-.16)/.38)
        edge+=vec(d*7,6,6)*curve[...,None]-vec(3*d,1,7)*recess[...,None]
        edge=mix(edge,self.rear(s*0+d,w),smooth((s-.81)/.19)[...,None])
        edge[...,2]+=d*d*18*(1-s)*smooth((s-.76)/.22)
        return edge

    def hood(self,xyz):
        x,y,z=np.moveaxis(xyz,-1,0)
        pouch=smooth((-z-32)/150)*smooth((y-102)/175)
        # Roll the two bottom courses back onto the upper back instead of
        # ending them as a blade above it. Limit contact to the rear pouch.
        z+=smooth((y-224)/82)*smooth((-z-74)/65)*3
        y+=9*smooth((abs(x)-110)/35)*bell(y-143,38)
        if self.free:
            z=z*(1-.15*smooth((-z-40)/110))
            y=y+6*pouch
        if self.walk:
            x=x+6*sin(self.p-.48)*pouch
            z=z-6*cos(2*self.p-.69)*pouch
        return self.balance(self.support(x,y,z),.18*pouch)

    def hood_panels(self,out):
        u,v=grid(88,48)
        r=u*2-1
        back=self.rear(r,v)
        lip=back[0]
        # Roll the lip continuously into a separate inner skin.
        inner=back+vec(-r*4.4,2.4+1.6*v,4.7*cos(.5*r*pi))
        out.patch('hood',self.hood(back),shade=.994-.083*bell(v-.076,.012)-.032*bell(r,.026))
        out.patch('lining',self.hood(inner),True,shade=.97-.17*v)
        out.cord('lining',self.hood(back[:,44]),1.2,.89)
        out.cord('lining',self.hood(back[4]),.84,.85)
        for outside,inside in [(lip,inner[0])]:
            a=np.linspace(0,1,7)[:,None,None]
            roll=mix(outside,inside,a)+vec(0,-2.9,-1.7)*sin(pi*a)
            # Original top-facing print strip on the rolled return.
            uv=out.uv['rim'][-390:].reshape(6,65,2)
            x=np.linspace(0,1,89)
            chart=np.stack([np.stack([np.interp(x,np.linspace(0,1,65),row[:,i]) for i in [0,1]],axis=-1) for row in uv])
            out.patch('rim',self.hood(roll[:6]),True,chart=chart)
            out.patch('lining',self.hood(roll[5:]),shade=.85)
        u,t=grid(88,26)
        rr=u*2-1
        # Pattern the return on the actual curved back. A straight loft from
        # the pouch to the collar would cut through the upper back.
        tuck=self.hood(self.rear(rr,rr*0+1))
        arc=cos(rr*pi*.5)
        height=.29*arc**1.36*(1-t)
        bridge=self.body(-1,mix(.565*sin(rr*pi*.5),.5*rr,t),height)
        bridge[...,2]-=(3.3*arc+1.1)*sin(pi*t)**.65
        bridge=mix(tuck,bridge,smooth(t/.125)[...,None])
        out.patch('lining',bridge,shade=.65+.22*t)
        for i,d in enumerate((-1,1)):
            u,v=grid(40,44)
            s=v+u*(1-v)
            w=(s-v)/np.maximum(.00001,s)
            cover=self.facing(d,s,w)
            inside=cover+vec(-4.3*d*s,2.6,-4.7*(1-s))
            out.patch('rim',self.hood(cover),d<0,i*2804,shade=.98-.093*bell(w-.14,.031)-.18*bell(w-.75,.128)*smooth((s-.19)/.44))
            out.patch('lining',self.hood(inside),d>0,shade=.96-.12*w)
            a=np.linspace(0,1,7)[:,None,None]
            edge=mix(cover[:,0],inside[:,0],a)+vec(d*1.1,-3,1)*sin(pi*a)
            out.patch('lining',self.hood(edge),shade=.98)
            out.cord('lining',self.hood(self.facing(d,s[:,0],s[:,0]*0+.15)),.75,.88)
            # Close the seam allowances to the front collar and rear side.
            collar=self.body(1,u[0]*d*.5,u[0]*0)
            out.patch('lining',mix(self.hood(cover[0]),collar,a),shade=.82)
            # The two outside rows now coincide. Sew the inside returns too.
            facing_return=self.rear(d+v[:,0]*0,1-v[:,0])+vec(-4.4*d,2.4+1.6*(1-v[:,0]),0)
            out.patch('lining',mix(self.hood(inside[:,-1]),self.hood(facing_return),a),shade=.92)

    def make(self,uv):
        out=Cut(uv)
        self.hood_panels(out)
        for name,f in [('front',1),('back',-1)]:
            u,t=grid(96,100)
            r=2*u-1
            cloth=self.body(f,r,t)
            shade=1-.14*bell(t-.49,.145)*smooth((abs(r)-.79)/.2)-.075*bell(t-.998,.01)
            out.patch(name,cloth,f>0,shade=shade)
            out.cord('shell',cloth[0,24:73],2.65,.84)
            u,t=grid(96,8)
            belt=self.body(f,u*2-1,1,t)
            out.patch(name,belt,f>0,9797,.968-.108*bell(t,.085),1)

            out.cord('shell',belt[-1],1.96,.89)
            out.patch('inside',belt[::-1]*vec(.981,1,.953),shade=.78)
            for k,d in enumerate((1,-1)):
                start=10670+k*5243
                u,t=grid(48,76)
                arm=self.arm(f,d,u,t,0)
                ao=.997-.12*bell(t,.045)-.14*bell(u-1,.24)*bell(t-.13,.26)
                # The seam is a narrow return in the printed panel. A plain
                # tube here used to cut marks crossing the shoulder in two.
                arm[1,:,2]+=f*1.7*sin(pi*u[1])
                ao[0]*=.91
                ao[2]*=.954
                out.patch(name,arm,f*d<0,start,ao)

                u,t=grid(48,8)
                cuff=self.arm(f,d,u,t*0+1,t)
                out.patch(name,cuff,f*d<0,start+3773,.957-.14*bell(t,.06),1)

                out.cord('shell',cuff[-1],2.3,.9)
                middle=(cuff[:,:1]+cuff[:,-1:])*.5
                out.patch('inside',mix(cuff,middle,.116),shade=.74-.12*(1-t))
            if f==1:
                u,v=grid(56,40)
                width=169+79*np.minimum(1,v/.63)**1.68-11*smooth((v-.68)/.34)
                width-=12*smooth((v-.93)/.07)
                # Round the point where each folded hand opening turns down.
                for _ in range(3):width[1:-1]=.5*width[1:-1]+.25*(width[2:]+width[:-2])
                pocket_uv=vec(887+(2*u-1)*width,568+234*v)
                # Evaluate the body surface under the pocket using its print
                # registration, then raise the folded strips and openings.
                r,t=inverse_panel(uv[name][:9797].reshape(101,97,2),pocket_uv)
                pocket=self.body(1,r,t)
                dist=np.minimum(u,1-u)
                lip=bell(dist-.025,.045)*bell(v-.29,.38)
                pocket[...,2]+=3+5.9*lip+9*sin(pi*u)*sin(pi*v)-2*bell(dist-.062,.016)+3*bell(v-.05,.035)
                out.patch(name,pocket,True,22514,1-.133*bell(dist-.055,.012)-.117*bell(v-.05,.012)-.14*bell(dist,.011)-.105*bell(v,.015),chart=pocket_uv)
                for i in [0,-1]:

                    return_edge=np.linspace(0,1,4)[:,None,None]
                    out.patch('inside',pocket[:,i]-vec(0,0,9)*return_edge,shade=.72)
        panels=out.finish()
        if self.wave:
            for xyz,_,_,_ in panels.values():xyz[:]=self.breeze(xyz)
        return panels

def inverse_panel(panel,uv):
    u,v=grid(56,40)
    r=(uv[...,0]-887)/290
    t=v*.32+.68
    for _ in range(7):
        x=(r+1)*48
        y=t*100
        i,j=np.clip(x.astype(int),0,95),np.clip(y.astype(int),0,99)
        a,b=(x-i)[...,None],(y-j)[...,None]
        p=mix(mix(panel[j,i],panel[j,i+1],a),mix(panel[j+1,i],panel[j+1,i+1],a),b)
        r+=(uv[...,0]-p[...,0])/294
        t+=(uv[...,1]-p[...,1])/616
    return r,np.minimum(1,t)
