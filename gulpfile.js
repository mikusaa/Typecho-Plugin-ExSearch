const { Transform } = require('stream');
const gulp = require('gulp');
const sass = require('gulp-sass')(require('sass'));
const prefix = require('gulp-autoprefixer').default;
const minify = require('gulp-clean-css');
const rev = require('gulp-rev').default;
const revCollector = require('gulp-rev-collector');
const terser = require('terser');
const del = require('del');

const prefixerOptions = {
    overrideBrowserslist: ['last 2 versions']
};

function minifyJs() {
    return new Transform({
        objectMode: true,
        transform(file, _enc, cb) {
            if (file.isNull()) {
                cb(null, file);
                return;
            }
            terser.minify(file.contents.toString('utf8'))
                .then((result) => {
                    file.contents = Buffer.from(result.code);
                    cb(null, file);
                })
                .catch(cb);
        }
    });
}

// 删除旧版与临时文件
gulp.task('clean', () => del.deleteAsync(['build', 'temp']));

// CSS 编译与打包
gulp.task('pack:css', () => gulp.src('./assets/ExSearch.scss')
    .pipe(sass().on('error', sass.logError))
    .pipe(prefix(prefixerOptions))
    .pipe(minify())
    .pipe(rev())
    .pipe(gulp.dest('./build/assets/'))
    .pipe(rev.manifest())
    .pipe(gulp.dest('./temp/rev/css')));

// 主 JS 压缩混淆
gulp.task('pack:js', () => gulp.src('./assets/ExSearch.js')
    .pipe(minifyJs())
    .pipe(rev())
    .pipe(gulp.dest('./build/assets/'))
    .pipe(rev.manifest())
    .pipe(gulp.dest('temp/rev/js')));

// 静态文件加戳
gulp.task('md5', () => gulp.src(['temp/rev/**/*.json', './*.php'])
    .pipe(revCollector())
    .pipe(gulp.dest('./build/')));

// 无需处理的文件
gulp.task('move:fonts', () => gulp.src(['./assets/iconfont*'], { encoding: false })
    .pipe(gulp.dest('./build/assets/')));

gulp.task('move:cache', () => gulp.src('./cache/.gitignore', { allowEmpty: true })
    .pipe(gulp.dest('./build/cache/')));

gulp.task('move:docs', () => gulp.src(['./LICENSE', './README.md'])
    .pipe(gulp.dest('./build/')));

gulp.task('move', gulp.parallel('move:fonts', 'move:cache', 'move:docs'));

gulp.task('default', gulp.series('clean', gulp.parallel('pack:css', 'pack:js'), 'md5', 'move'));
