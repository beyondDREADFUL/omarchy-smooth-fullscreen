// cap out.raw seconds : first output, every frame, half size BGRX; out.raw.t has the times (epoch ms)
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include "sc.h"
static struct wl_shm*shm;static struct wl_output*out;static struct zwlr_screencopy_manager_v1*m;
static int w,h,st,fmt,ready,fail,inited;static struct wl_buffer*buf;static unsigned char*px;
static double now(){struct timespec t;clock_gettime(CLOCK_REALTIME,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
static void g(void*d,struct wl_registry*r,uint32_t n,const char*i,uint32_t v){if(!strcmp(i,"wl_shm"))shm=wl_registry_bind(r,n,&wl_shm_interface,1);else if(!strcmp(i,"wl_output")&&!out)out=wl_registry_bind(r,n,&wl_output_interface,1);else if(!strcmp(i,"zwlr_screencopy_manager_v1"))m=wl_registry_bind(r,n,&zwlr_screencopy_manager_v1_interface,3);}
static void gr(void*d,struct wl_registry*r,uint32_t n){}
static void fb(void*d,struct zwlr_screencopy_frame_v1*f,uint32_t F,uint32_t W,uint32_t H,uint32_t S){fmt=F;w=W;h=H;st=S;}
static void fl(void*d,struct zwlr_screencopy_frame_v1*f,uint32_t x){}
static void rd(void*d,struct zwlr_screencopy_frame_v1*f,uint32_t a,uint32_t b,uint32_t c){ready=1;}
static void ff(void*d,struct zwlr_screencopy_frame_v1*f){fail=1;}
static void dm(void*d,struct zwlr_screencopy_frame_v1*f,uint32_t a,uint32_t b,uint32_t c,uint32_t e){}
static void ld(void*d,struct zwlr_screencopy_frame_v1*f,uint32_t a,uint32_t b,uint32_t c){}
static void bd(void*d,struct zwlr_screencopy_frame_v1*f){
 if(!inited){int fd=memfd_create("c",0);ftruncate(fd,st*h);px=mmap(0,st*h,3,MAP_SHARED,fd,0);struct wl_shm_pool*p=wl_shm_create_pool(shm,fd,st*h);buf=wl_shm_pool_create_buffer(p,0,w,h,st,fmt);inited=1;}
 zwlr_screencopy_frame_v1_copy(f,buf);}
static const struct zwlr_screencopy_frame_v1_listener L={fb,fl,rd,ff,dm,ld,bd};
int main(int c,char**v){struct wl_display*d=wl_display_connect(0);struct wl_registry*r=wl_display_get_registry(d);static const struct wl_registry_listener R={g,gr};wl_registry_add_listener(r,&R,0);wl_display_roundtrip(d);
 double T=atof(v[2])*1000,t0=now();int max=T/1000*65+10,n=0;unsigned char*all=0;double*ts=malloc(max*8);
 while(now()-t0<T&&n<max){ready=fail=0;struct zwlr_screencopy_frame_v1*f=zwlr_screencopy_manager_v1_capture_output(m,0,out);zwlr_screencopy_frame_v1_add_listener(f,&L,0);while(!ready&&!fail)if(wl_display_dispatch(d)<0)return 2;zwlr_screencopy_frame_v1_destroy(f);if(fail)continue;
  if(!all)all=malloc((size_t)max*(w/2)*(h/2)*4);ts[n]=now();unsigned*o=(unsigned*)(all+(size_t)n*(w/2)*(h/2)*4);for(int y=0;y<h/2;y++){unsigned*s=(unsigned*)(px+y*2*st);for(int x=0;x<w/2;x++)*o++=s[x*2];}n++;}
 FILE*o=fopen(v[1],"w");fwrite(all,(size_t)(w/2)*(h/2)*4,n,o);fclose(o);char b[999];snprintf(b,999,"%s.t",v[1]);o=fopen(b,"w");for(int i=0;i<n;i++)fprintf(o,"%.1f\n",ts[i]);fclose(o);fprintf(stderr,"%d frames %dx%d fmt %x\n",n,w/2,h/2,fmt);}
