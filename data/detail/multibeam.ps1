param([string]$Tiles)
$ErrorActionPreference='Stop'
Add-Type -CompilerOptions '/optimize' -TypeDefinition @"
using System;
using System.IO;
using System.IO.Compression;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using System.Security.Cryptography;
using System.Threading.Tasks;
public static class SurveyReader {
 static List<object[]> ReadGrid(ZipArchiveEntry entry){
    using var input=entry.Open();
    byte[] a=new byte[checked((int)entry.Length)];
    input.ReadExactly(a);
    int p=0;
    double header(string name){
        int start=p;
        while(a[p++]!=10){}
        var fields=System.Text.Encoding.ASCII.GetString(a,start,p-start).Split((char[])null,StringSplitOptions.RemoveEmptyEntries);
        if(fields[0].ToLowerInvariant()!=name) throw new InvalidDataException(name);
        return double.Parse(fields[1],CultureInfo.InvariantCulture);
    }
    int w=(int)header("ncols"), h=(int)header("nrows");
    int x=(int)header("xllcorner"),y=(int)header("yllcorner");
    if(x%50!=0||y%50!=0||header("cellsize")!=.5||header("nodata_value")!=-9999)throw new InvalidDataException();
    var result=new List<object[]>();
    var sum=new double[w/100+1];var count=new int[sum.Length];
    for(int i=h-1;i>=0;i--){
        for(int j=0;j<w;j++){
            while(a[p]<=32)p++;
            bool neg=a[p]==45;
            if(neg)p++;
            int start=p;
            double v=0,scale=1;
            while(p<a.Length && (uint)(a[p]-48)<10)v=v*10+(a[p++]-48);
            if(p<a.Length&&a[p]==46){
                p++;
                while(p<a.Length && (uint)(a[p]-48)<10){
                    v=v*10+(a[p++]-48);scale*=10;
                }
            }
            if(p==start||(p<a.Length&&a[p]>32))throw new InvalidDataException(entry.Name+" at "+p);
            if(neg&&v==9999*scale)continue;
            sum[j/100]+=(float)((neg?-v:v)/scale); count[j/100]++;
        }
        if(i%100==0){
            for(int j=0;j<w/100;j++){
                double value=Math.Round(10*sum[j]/count[j]);
                if(i+100<=h&&count[j]>=9000&&Math.Abs(value)<32768)
                    result.Add(new object[]{x+j*50,y+i/100*50,(int)value,entry.Name});
                sum[j]=0;count[j]=0;
            }
        }
    }
    while(p<a.Length&&a[p]<=32)p++;
    if(p!=a.Length)throw new InvalidDataException(entry.Name);
    return result;
 }
 public static void Run(string tiles){
    using var file=File.CreateText("survey.jsonl");
    Parallel.ForEach(Directory.GetFiles(tiles,"bathymetry*.zip"),new ParallelOptions{MaxDegreeOfParallelism=4},path=>{
        var rows=new List<object[]>();
        using var z=ZipFile.OpenRead(path);
        foreach(var entry in z.Entries) {
           try {rows.AddRange(ReadGrid(entry));}
           catch(Exception ex) when (ex is InvalidDataException || ex is IndexOutOfRangeException){lock(file) File.AppendAllText("excluded.log",Path.GetFileName(path)+" "+entry.Name+" "+ex.Message+"\n");}
        }
        using var stream=File.OpenRead(path);
        string digest=Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();
        lock(file){
            file.WriteLine(JsonSerializer.Serialize(new object[]{Path.GetFileName(path),digest,rows}));
            file.Flush();
        }
    });
 }
}
"@
[SurveyReader]::Run($Tiles)
