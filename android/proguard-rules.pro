# VetAssist R8 kurallari. Kutuphanelerin kendi proguard.txt dosyalari build_all.ps1 tarafindan ayrica eklenir.

# Web kodu bu metotlari adlariyla cagirir (window.AndroidBridge.*)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface,*Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions

# Cokme raporlari mapping.txt ile cozulebilsin
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Android varsayilanlari (proguard-android-optimize.txt karsiligi)
-allowaccessmodification
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
-keepclassmembers class * implements android.os.Parcelable {
    public static final ** CREATOR;
}
-keepclassmembers public class * extends android.view.View {
    void set*(***);
    *** get*();
}
