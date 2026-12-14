import bpy as b, math, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
def material(color):
 m=b.data.materials.new(str(color));m.diffuse_color=(*color,1);m.roughness=.46;return m
ink=material((.032,.043,.084));gold=material((1,.62,.095));pink=material((1,.23,.21));white=material((1,.95,.8));black=material((.003,.004,.01))
def ball(pos,size,m,tilt=0):
 b.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,location=pos)
 o=b.context.object;o.scale=size;o.rotation_euler.y=tilt;o.data.materials.append(m);b.ops.object.shade_smooth()
def line(points,r,m):
 c=b.data.curves.new('stroke','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=4;c.use_fill_caps=True
 p=c.splines.new('BEZIER');p.bezier_points.add(len(points)-1)
 for a,x in zip(p.bezier_points,points):a.co=x;a.handle_right_type=a.handle_left_type='AUTO'
 o=b.data.objects.new('stroke',c);s.collection.objects.link(o);c.materials.append(m)
line([(0,.4,-1.9),(1.7,.5,-1.55),(2,.6,-.54),(2.38,.6,-.2)],.19,ink)
ball((2.38,.6,-.2),(.19,)*3,ink)
ball((0,0,-1.9),(1.17,.94,1.55),ink)
ball((0,-.1,-.95),(1.07,.95,.23),pink)
ball((0,-1.03,-1.13),(.24,)*3,gold)
ball((0,0,.35),(1.62,1.14,1.29),ink)
for i in [-1,1]:
 for y,z,r,m in [(0,1.46,.76,ink),(-.29,1.43,.49,pink)]:
  b.ops.mesh.primitive_cone_add(vertices=48,radius1=r,radius2=.09,depth=r*2.24,location=(i*1.07,y,z),rotation=(0,i*.33,0))
  o=b.context.object;o.data.materials.append(m);q=o.modifiers.new('round','BEVEL');q.width=.105;q.segments=6;b.ops.object.shade_smooth()
 x=i*.65
 ball((x,-1,.45),(.48,.235,.55),gold)
 ball((x-.09,-1.18,.47),(.315,.15,.415),black)
 ball((x-.19,-1.32,.65),(.088,)*3,white)
 ball((i*1.06,-.87,-.04),(.155,.046,.074),pink)
 for j in range(2):line([(1.25*i,-.74,.12-j*.22),(1.91*i,-.71,.22-j*.42)],.025,ink)
 line([(0,-1.16,-.1),(.14*i,-1.15,-.2),(.29*i,-1.12,-.12)],.029,white)
 ball((i*.85,-.92,-1.94),(.44,.46,.68),ink,i*.28)
ball((0,-1.17,-.004),(.124,.08,.086),pink)
for pos,power,size in [((-4,-5,6),900,5),((4,2,4),1250,3),((4,-4,0),260,4)]:
 b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add(location=(-2,-14,1));s.camera=o=b.context.object;o.rotation_euler=(Vector((.15,0,-.48))-o.location).to_track_quat('-Z','Y').to_euler();o.data.type='ORTHO';o.data.ortho_scale=6
s.render.engine='CYCLES';s.cycles.use_denoising=False;s.cycles.samples=16;s.render.film_transparent=True;s.render.resolution_x=s.render.resolution_y=1100;s.render.image_settings.file_format='PNG';s.render.filepath=os.path.abspath('assets/mascot.png')
b.ops.render.render(write_still=True)
