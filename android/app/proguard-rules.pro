# JS 桥靠反射调用，名字必须保留
-keep class com.lyu323.m3ecanvas.NativeBridge { *; }
-keepclassmembers class com.lyu323.m3ecanvas.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.lyu323.m3ecanvas.MainActivity { *; }
-keep class com.lyu323.m3ecanvas.SpaPathHandler { *; }
