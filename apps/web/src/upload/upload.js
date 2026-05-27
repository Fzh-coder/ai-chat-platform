// 引入文件哈希计算库，用于计算文件摘要
import SparkMD5 from 'spark-md5';
import { checkFile, mergeChunck, uploadChunck } from './api';

const CHUNCK_SIZE = 2 * 1024 * 1024;
const MAX_FILE_TEXT_LENGTH = 20000;

const READABLE_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'log',
  'xml',
  'html',
  'htm',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'java',
  'css',
  'sql',
  'yml',
  'yaml',
]);

//从文件名里取后缀名，并转换成小写
const getFileExtension = (fileName = '') => {
  const parts = fileName.split('.');
  return parts.length > 1 ? parts.pop().toLowerCase() : '';
};

const canReadAsText = (file) => {
  const ext = getFileExtension(file.name);
  return file.type.startsWith('text/') || READABLE_EXTENSIONS.has(ext); //可以按文本文件读取的两种情况
};

//把文件内容真正读成字符串
const readFileText = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file content'));
    reader.readAsText(file, 'utf-8');
  });

// 创建文件分片
export const createChunck = (file) => {
  const chuncks = [];
  let index = 0;
  for (let i = 0; i < file.size; i += CHUNCK_SIZE) {
    chuncks.push({
      index: index++,
      file: file.slice(i, i + CHUNCK_SIZE),
    });
  }
  return chuncks;
};

// 计算断点续传所需的文件哈希（整个文件的哈希）
export const calculateHash = (chunck) => {
  return new Promise((res) => {
    const spark = new SparkMD5.ArrayBuffer(); //创建一个md5累加器
    const reader = new FileReader();
    let currChunckIndex = 0;

    const readNextChunck = () => {
      reader.readAsArrayBuffer(chunck[currChunckIndex].file);
    };

    reader.onload = (e) => {
      spark.append(e.target.result);
      currChunckIndex++;

      if (currChunckIndex < chunck.length) {
        readNextChunck();
      } else {
        res(spark.end());
      }
    };

    readNextChunck();
  });
};

// 并发上传分片（每次 3 个，兼顾速度）
const uploadChuncksConcurrently = async (
  chuncks,
  fileId,
  fileName,
  uploadedIndexes,
  onProgress
) => {
  const concurrentCount = 3;
  const totalChuncks = chuncks.length;
  let completedCount = uploadedIndexes.length;

  // 过滤掉已上传的分片
  const unUploadedChuncks = chuncks.filter((chunck) => !uploadedIndexes.includes(chunck.index));

  // 上传单个分片
  const uploadSingleChunck = async (chunck) => {
    const formData = new FormData();
    formData.append('file', chunck.file);
    formData.append('fileIndex', chunck.index);
    formData.append('fileId', fileId);
    formData.append('fileName', fileName);

    await uploadChunck(formData);
    completedCount++;

    onProgress(Math.round((completedCount / totalChuncks) * 100));
  };

  // 分批上传
  const batchUpload = async () => {
    const batch = unUploadedChuncks.splice(0, concurrentCount);
    if (batch.length === 0) return;

    await Promise.all(batch.map(uploadSingleChunck));
    await batchUpload();
  };

  await batchUpload();
  return completedCount === totalChuncks;
};

// 支持断点续传的文件上传主流程
export const uploadFile = async (file, onProgress) => {
  try {
    let extractedText = '';
    let textNotice = '';

    if (canReadAsText(file)) {
      try {
        const rawText = await readFileText(file);
        extractedText = rawText.slice(0, MAX_FILE_TEXT_LENGTH);
        if (rawText.length > MAX_FILE_TEXT_LENGTH) {
          textNotice = `文件内容较长，已截取前 ${MAX_FILE_TEXT_LENGTH} 字符进行解析。`;
        }
      } catch {
        textNotice = '文件已上传，但读取文本内容失败。';
      }
    } else {
      textNotice = '该文件类型暂不支持直接文本解析，已上传原文件。';
    }

    const chuncks = createChunck(file);
    if (chuncks.length === 0) {
      throw new Error('File is empty');
    }

    // 计算文件哈希
    const fileId = await calculateHash(chuncks);

    // 检查已上传的分片
    const checkResult = await checkFile(fileId, file.name);
    const uploadedIndexes = checkResult.uploaded || [];

    // 上传剩余分片
    const allUploaded = await uploadChuncksConcurrently(
      chuncks,
      fileId,
      file.name,
      uploadedIndexes,
      onProgress
    );

    if (!allUploaded) {
      throw new Error('File chunks did not upload completely');
    }

    // 通知服务端合并所有分片
    const mergeResult = await mergeChunck({
      fileId,
      fileName: file.name,
      totalChuncks: chuncks.length,
    });

    // 返回合并后的文件地址
    return {
      success: true,
      url: mergeResult.filePath || mergeResult.data?.filePath,
      extractedText,
      textNotice,
    };
  } catch (error) {
    console.log('Upload failed', error);
    return {
      success: false,
      error: error.message,
    };
  }
};
