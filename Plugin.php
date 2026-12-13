<?php if (!defined('__TYPECHO_ROOT_DIR__')) exit;?>

<?php
/**
 * Typecho 前端搜索插件
 * 
 * 本插件提供搜索实时响应、高亮功能。
 * 
 * @package ExSearch
 * @author 熊猫小A
 * @version 1.1.0
 * @link https://www.imalan.cn
 */
use Typecho\Widget;

class ExSearch_Plugin implements Typecho_Plugin_Interface
{
    /**
     * 激活插件方法,如果激活失败,直接抛出异常
     * 
     * @access public
     * @return void
     * @throws Typecho_Plugin_Exception
     */
    public static function activate()
    {
        // hook for header and footer
        Typecho_Plugin::factory('Widget_Archive')->header = array('ExSearch_Plugin', 'header');
        Typecho_Plugin::factory('Widget_Archive')->footer = array('ExSearch_Plugin', 'footer');

        // 添加路由
        Helper::addRoute("route_ExSearch","/ExSearch","ExSearch_Action",'action');

        $db= Typecho_Db::get();

        // 创建表
        $dbname =$db->getPrefix() . 'exsearch';
        $sql = "SHOW TABLES LIKE '%" . $dbname . "%'";
        if (count($db->fetchAll($sql)) == 0) {
            $sql = '
            DROP TABLE IF EXISTS `'.$dbname.'`;
            create table `'.$dbname.'` (
                `id` int unsigned auto_increment,
                `key` char(32) not null,
                `data` longtext,
                primary key (`id`)
            ) default charset=utf8mb4';
 
            $sqls = explode(';', $sql);
            foreach ($sqls as $sql) {
                $db->query($sql);
            }
        } else {
            $db->query($db->delete('table.exsearch')->where('id >= ?', 0));
        }

        // 注册文章、页面保存时的 hook（JSON 写入数据库）
        Typecho_Plugin::factory('Widget_Contents_Post_Edit')->finishPublish = array('ExSearch_Plugin', 'save');
        Typecho_Plugin::factory('Widget_Contents_Page_Edit')->finishPublish = array('ExSearch_Plugin', 'save');
    }

    /**
     * 禁用插件方法,如果禁用失败,直接抛出异常
     * 
     * @static
     * @access public
     * @return void
     * @throws Typecho_Plugin_Exception
     */
    public static function deactivate()
    {
        // 删除路由
        Helper::removeRoute("route_ExSearch");
        
        // Drop 表
        $db= Typecho_Db::get();
        $dbname =$db->getPrefix() . 'exsearch';
        $sql = 'DROP TABLE IF EXISTS `'.$dbname.'`';
        $db->query($sql);
    }

    /**
     * 获取插件配置面板
     * 
     * @access public
     * @param Typecho_Widget_Helper_Form $form 配置面板
     * @return void
     */
    public static function config(Typecho_Widget_Helper_Form $form){
?>
<p>
    <h3>使用方式</h3>
    &lt;button class=&quot;search-form-input&quot;&gt;搜索&lt;/button&gt;
</p>
<p>启用插件后请保存一次设置。保存插件设置后请<a href="<?php Helper::options()->index('/ExSearch?action=rebuild'); ?>" target="_blank">重建索引</a>。重建索引会清除所有缓存数据。</p>
<?php
        // JSON 静态化
        $t = new Typecho_Widget_Helper_Form_Element_Radio(
            'static',
            array('true' => '是','false' => '否'),
            'false',
            '静态化',
            '静态化可以节省数据库调用，降低服务器压力。<mark>若需启用，需要保证本插件目录中 cache 文件夹可写。</mark>'
        );
        $form->addInput($t);

    }

    /**
     * 个人用户的配置面板
     * 
     * @access public
     * @param Typecho_Widget_Helper_Form $form
     * @return void
     */
    public static function personalConfig(Typecho_Widget_Helper_Form $form){}

    /**
     * 更新数据库
     * 
     * @access public
     * @return void
     */
    public static function save()
    {
        $db = Typecho_Db::get();

        // 防止过大的内容导致 MySQL 报错，需要高级权限
        // $sql = 'SET GLOBAL max_allowed_packet=4294967295;';
        // $db->query($sql);

        // 删除原本的记录
        self::clean();

        // 获取搜索范围配置，query 对应内容
        $postsData = self::buildContents('post');
        $pagesData = self::buildContents('page');
        $metas = self::buildMetas($postsData['cids']);

        $cache = array(
            'posts' => $postsData['items'],
            'pages' => $pagesData['items'],
            'categories' => $metas['categories'],
            'tags' => $metas['tags']
        );

        $json = json_encode($cache, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            throw new Typecho_Plugin_Exception('ExSearch 索引编码失败', 1);
        }
        $md5 = md5($json);

        if(Helper::options()->plugin('ExSearch')->static == 'true')
        {
            $code = file_put_contents(__DIR__.'/cache/cache-'.$md5.'.json', $json);
            if($code === false || $code < 1)
            {
                throw new Typecho_Plugin_Exception('ExSearch 索引写入失败，请保证缓存目录可写', 1);
            }
            $db->query($db->insert('table.exsearch')->rows(array(
                'key' => $md5,
                'data' => ''
            )));
        }
        else
        {
            $dbData = preg_replace_callback('/[\x{10000}-\x{10FFFF}]/u', function ($match) {
                return substr(json_encode($match[0]), 1, -1);
            }, $json);
            $db->query($db->insert('table.exsearch')->rows(array(
                'key' => $md5,
                'data' => $dbData
            )));
        }
    }

    /**
     * 删除缓存（数据库与静态缓存）
     * 
     * @access private
     * @return bool
     */
    private static function clean()
    {
        $db = Typecho_Db::get();
        $dbname = $db->getPrefix() . 'exsearch';
        $sql = "SHOW TABLES LIKE '%" . $dbname . "%'";
        if(count($db->fetchAll($sql)) != 0){
            $db->query($db->delete('table.exsearch')->where('id >= ?', 0));
        }

        // 删除静态缓存
        foreach (glob(__DIR__.'/cache/*.json') as $file) {
            unlink($file);
        }
    }

    /**
     * 清洗正文 HTML 为紧凑纯文本
     *
     * @access private
     * @param string $html
     * @return string
     */
    private static function cleanText($html)
    {
        $text = preg_replace('/<(script|style)\b[^>]*>.*?<\/\1>/is', ' ', (string) $html);
        $text = preg_replace('/<\/?(?:p|div|br|li|tr|td|th|h[1-6]|blockquote|pre|hr)\b[^>]*>/i', ' ', $text);
        $text = strip_tags($text);
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = preg_replace('/[\x{00A0}\s]+/u', ' ', $text);
        return trim($text);
    }

    /**
     * 生成文章或页面索引
     *
     * @access private
     * @param string $type
     * @return array
     */
    private static function buildContents($type)
    {
        $db = Typecho_Db::get();
        $rows = $db->fetchAll($db->select()->from('table.contents')
                ->where('table.contents.type = ?', $type)
                ->where('table.contents.status = ?', 'publish')
                ->where('table.contents.password IS NULL')
                ->order('table.contents.created', Typecho_Db::SORT_DESC));
        $items = array();
        $cids = array();
        foreach ($rows as $row) {
            $widget = self::widget('Contents', $row['cid']);
            $items[] = array(
                'title' => $row['title'],
                'path' => $widget->permalink,
                'text' => self::cleanText($widget->content)
            );
            $cids[] = (int) $row['cid'];
        }
        return array(
            'items' => $items,
            'cids' => $cids
        );
    }

    /**
     * 生成去重后的分类与标签索引
     *
     * @access private
     * @param array $cids
     * @return array
     */
    private static function buildMetas($cids)
    {
        $categories = array();
        $tags = array();

        if (empty($cids)) {
            return array(
                'categories' => $categories,
                'tags' => $tags
            );
        }

        $db = Typecho_Db::get();
        $relations = $db->fetchAll($db->select('mid')->from('table.relationships')
                ->where('table.relationships.cid IN ?', $cids));

        $seen = array();
        foreach ($relations as $relation) {
            $mid = (int) $relation['mid'];
            if (isset($seen[$mid])) {
                continue;
            }
            $seen[$mid] = true;

            $meta = self::widget('Metas', $mid);
            if ($meta->type == 'category') {
                $categories[] = array(
                    'name' => $meta->name,
                    'slug' => $meta->slug,
                    'permalink' => $meta->permalink
                );
            } elseif ($meta->type == 'tag') {
                $tags[] = array(
                    'name' => $meta->name,
                    'slug' => $meta->slug,
                    'permalink' => $meta->permalink
                );
            }
        }

        return array(
            'categories' => $categories,
            'tags' => $tags
        );
    }

    /**
     * 根据 cid 生成对象
     * 
     * @access private
     * @param string $table 表名, 支持 contents, comments, metas, users
     * @return Widget_Abstract
     */
    private static function widget($table, $pkId)
    {
        $table = ucfirst($table);
        if (!in_array($table, array('Contents', 'Comments', 'Metas', 'Users'))) {
            return NULL;
        }
        $keys = array(
            'Contents'  =>  'cid',
            'Comments'  =>  'coid',
            'Metas'     =>  'mid',
            'Users'     =>  'uid'
        );
        $className = "Widget_Abstract_{$table}";
        $key = $keys[$table];
        $db = Typecho_Db::get();
        $widget = Widget::widget($className);
        
        $db->fetchRow(
            $widget->select()->where("{$key} = ?", $pkId)->limit(1),
                array($widget, 'push'));
        return $widget;
    }
    
    /**
     * 输出头部
     * 
     * @access public
     * @return void
     */
    public static function header()
    {
        $setting = Helper::options()->plugin('ExSearch');
?>
<link rel="stylesheet" href="<?php Helper::options()->pluginUrl('ExSearch/assets/ExSearch-de9af628e5.css'); ?>">
<!--插件配置-->
<script>
ExSearchConfig = {
    root : "",
    api : "<?php 
        $db = Typecho_Db::get();
        $row = $db->fetchRow($db->select()->from('table.exsearch')
                ->order('table.exsearch.id', Typecho_Db::SORT_DESC)
                ->limit(1));
        $key = empty($row) ? '' : $row['key'];
        if($setting->static == 'true' && !empty($key)){
            Helper::options()->pluginUrl('ExSearch/cache/cache-'.$key.'.json');
        }else{
            Helper::options()->index('/ExSearch/?action=api&key='.$key);
        }
    ?>"
}
</script>
<?php
    }

    /**
     * 在底部输出所需 JS
     * 
     * @access public
     * @param Typecho_Widget_Helper_Form $form
     * @return void
     */
    public static function footer()
    {
?>
<script src="<?php Helper::options()->pluginUrl('ExSearch/assets/ExSearch-9a55b34120.js'); ?>"></script>
<?php
    }
}
